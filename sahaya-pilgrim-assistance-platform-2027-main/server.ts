import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { allocateBookingOnServer } from './server/bookingService.ts';
import {
  confirmAdvanceThreeDayOnServer,
  confirmCheckInOnServer,
  completeIvrProfileOnServer,
  fetchBookingEventsOnServer,
  lookupBookingsOnServer,
  updateWheelchairCustodyOnServer,
  verifyPilgrimIdentityOnServer,
  verifyQrPassOnServer,
} from './server/operationsService.ts';
import {
  assignVolunteerTaskOnServer,
  releaseVolunteerTaskOnServer,
  updateVolunteerTaskStatusOnServer,
} from './server/volunteerTaskService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Lightweight per-IP sliding-window rate limiter for public booking submissions
const ipBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 40;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ipBuckets.get(ip);
  if (!entry || entry.resetAt <= now) {
    ipBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '48kb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'sahaya-booking-engine' });
  });

  // Trusted central automatic booking allocation endpoint for Pilgrim Portal, Voice IVR, Help Desk, and Offline Sync
  app.post('/api/bookings/allocate', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        reason: 'Too many booking requests. Please wait a moment and try again.',
      });
      return;
    }

    try {
      const result = await allocateBookingOnServer(
        req.body,
        req.headers.authorization
      );
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason:
          err instanceof Error
            ? err.message
            : 'Unexpected central booking engine error.',
      });
    }
  });

  // Stage 3E: Indexed, role-scoped booking lookup (removes 100-booking browser limitation)
  app.post('/api/bookings/lookup', async (req, res) => {
    try {
      const result = await lookupBookingsOnServer(req.body, req.headers.authorization);
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason: err instanceof Error ? err.message : 'Booking lookup failed.',
      });
    }
  });

  // Stage 3C/3D: Server-side tamper-evident QR verification (logs every attempt to bookingEvents)
  app.post('/api/qr/verify', async (req, res) => {
    try {
      const result = await verifyQrPassOnServer(req.body, req.headers.authorization);
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason: err instanceof Error ? err.message : 'QR verification failed.',
      });
    }
  });

  // Stage 3D/3I: Transactional replay-safe check-in
  app.post('/api/qr/checkin', async (req, res) => {
    try {
      const result = await confirmCheckInOnServer(req.body, req.headers.authorization);
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason: err instanceof Error ? err.message : 'Check-in failed.',
      });
    }
  });

  // Stage 3F: Identity & assistance eligibility verification (non-Aadhaar, non-photo)
  app.post('/api/bookings/:bookingId/verify-identity', async (req, res) => {
    try {
      const result = await verifyPilgrimIdentityOnServer(
        req.params.bookingId,
        req.body,
        req.headers.authorization
      );
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason: err instanceof Error ? err.message : 'Verification failed.',
      });
    }
  });

  // Stage 4E: Help Desk completion of incomplete IVR booking profile (preserves original bookingId)
  app.post('/api/bookings/:bookingId/complete-ivr', async (req, res) => {
    try {
      const result = await completeIvrProfileOnServer(
        req.params.bookingId,
        req.body,
        req.headers.authorization
      );
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason: err instanceof Error ? err.message : 'IVR profile completion failed.',
      });
    }
  });

  // Stage 3I: 3-day advance confirmation revalidation & signed QR issuance
  app.post('/api/bookings/:bookingId/confirm-3day', async (req, res) => {
    try {
      const result = await confirmAdvanceThreeDayOnServer(
        req.params.bookingId,
        req.body,
        req.headers.authorization
      );
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason: err instanceof Error ? err.message : '3-day confirmation failed.',
      });
    }
  });

  // Stage 3G: Trusted backend volunteer task assignment (double-assignment protected, zero PII)
  app.post('/api/volunteer-tasks/assign', async (req, res) => {
    try {
      const result = await assignVolunteerTaskOnServer(
        req.body,
        req.headers.authorization
      );
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason:
          err instanceof Error
            ? err.message
            : 'Unexpected volunteer assignment error.',
      });
    }
  });

  // Stage 3G: Release volunteer task assignment safely
  app.post('/api/volunteer-tasks/:taskId/release', async (req, res) => {
    try {
      const result = await releaseVolunteerTaskOnServer(
        req.params.taskId,
        req.headers.authorization
      );
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason: err instanceof Error ? err.message : 'Volunteer release failed.',
      });
    }
  });

  // Trusted backend volunteer task status transition (zero PII exposure)
  app.post('/api/volunteer-tasks/:taskId/status', async (req, res) => {
    try {
      const result = await updateVolunteerTaskStatusOnServer(
        req.params.taskId,
        req.body,
        req.headers.authorization
      );
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason:
          err instanceof Error
            ? err.message
            : 'Unexpected volunteer task update error.',
      });
    }
  });

  // Stage 3H: Transactional wheelchair custody state machine
  app.post('/api/wheelchairs/:assetId/custody', async (req, res) => {
    try {
      const result = await updateWheelchairCustodyOnServer(
        req.params.assetId,
        req.body,
        req.headers.authorization
      );
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason: err instanceof Error ? err.message : 'Wheelchair custody update failed.',
      });
    }
  });

  // Stage 2: Scoped immutable bookingEvents audit timeline query
  app.post('/api/audit/events', async (req, res) => {
    try {
      const result = await fetchBookingEventsOnServer(
        req.body,
        req.headers.authorization
      );
      const { httpStatus, ...payload } = result;
      res.status(httpStatus).json(payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        reason: err instanceof Error ? err.message : 'Audit timeline query failed.',
      });
    }
  });

  // Mount Vite middleware in development or serve built dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SAHAYA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SAHAYA server:', err);
  process.exit(1);
});
