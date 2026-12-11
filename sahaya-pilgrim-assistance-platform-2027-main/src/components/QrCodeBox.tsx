import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  value: string;
  label: string;
}

export const QrCodeBox: React.FC<QrCodeBoxProps> = ({ value, label }) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: 220,
      margin: 2,
      color: {
        dark: '#0F2B46',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value]);

  return (
    <div className="flex flex-col items-center bg-white border border-[#D8E2EC] rounded-lg p-4">
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={label}
          className="w-44 h-44 object-contain"
        />
      ) : (
        <div className="w-44 h-44 flex items-center justify-center text-sm text-[#486581] bg-[#F0F4F8] rounded">
          Generating QR...
        </div>
      )}
      <p className="mt-2 font-mono text-xs font-bold text-[#0F2B46] text-center">
        {label}
      </p>
      {value.startsWith('SAHAYA2.') && (
        <p className="mt-1 text-[11px] font-medium text-emerald-700 text-center">
          Server-Signed Tamper-Evident Pass · Zero PII Encoded
        </p>
      )}
    </div>
  );
};
