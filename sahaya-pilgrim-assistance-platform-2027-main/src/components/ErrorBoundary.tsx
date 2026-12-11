import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed.error && parsed.operationType) {
          friendly = `Database access notice (${parsed.operationType} on ${parsed.path || 'record'}): ${parsed.error}`;
        }
      } catch {
        // Plain message
      }
      return (
        <div className="min-h-screen bg-[#F7F9FB] flex items-center justify-center p-6">
          <div className="max-w-xl w-full bg-white border border-[#D8E2EC] rounded-xl p-8">
            <div className="flex items-center gap-3 text-[#B91C1C] mb-4">
              <AlertTriangle className="w-7 h-7 shrink-0" />
              <h1 className="text-2xl font-bold text-[#0F2438]">
                Unable to complete that action
              </h1>
            </div>
            <p className="text-base text-[#334E68] leading-relaxed mb-6 break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#0F2B46] text-white font-semibold hover:bg-[#173B5E] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Return to SAHAYA
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
