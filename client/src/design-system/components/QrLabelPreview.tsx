/**
 * client/src/design-system/components/QrLabelPreview.tsx
 * 100% Offline LAN Asset Tag & QR Code Preview Component (supports A4 3x8 grid & 50x30mm thermal label).
 * Reused by `QrPrintModal.tsx` in Phase 5 without any external network call.
 * Reference: docs/UI-DESIGN.md Section 3 & 4.3, docs/ARCHITECTURE.md Section 3.2 & 4.
 */

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export type QrLabelMode = 'a4-grid' | 'thermal-50x30';

export interface QrLabelAsset {
  id: number | string;
  code: string;
  name: string;
  deptName?: string | null;
  purchaseDate?: string | null;
  qrPayloadUrl?: string;
}

export interface QrLabelPreviewProps {
  items: readonly QrLabelAsset[];
  mode?: QrLabelMode;
  onModeChange?: (nextMode: QrLabelMode) => void;
  hospitalTitle?: string;
  baseUrl?: string;
  className?: string;
}

function buildDefaultQrPayload(id: number | string, baseUrl = '/QuanLyThietBiCNTT/'): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:3000';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${origin}${normalizedBase}devices?profileId=${encodeURIComponent(String(id))}`;
}

export function QrLabelPreview({
  items,
  mode = 'a4-grid',
  onModeChange,
  hospitalTitle = 'BV ĐKKV LONG KHÁNH',
  baseUrl = '/QuanLyThietBiCNTT/',
  className = ''
}: QrLabelPreviewProps): React.ReactElement {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  useEffect(() => {
    let isMounted = true;

    async function generateAll(): Promise<void> {
      const nextMap: Record<string, string> = {};
      for (const item of items) {
        const key = String(item.id);
        const payload = item.qrPayloadUrl || buildDefaultQrPayload(item.id, baseUrl);
        try {
          nextMap[key] = await QRCode.toDataURL(payload, {
            errorCorrectionLevel: 'M',
            width: 128,
            margin: 1,
            color: {
              dark: '#0F172A',
              light: '#FFFFFF'
            }
          });
        } catch {
          nextMap[key] = '';
        }
      }
      if (isMounted) {
        setQrMap(nextMap);
      }
    }

    void generateAll();
    return () => {
      isMounted = false;
    };
  }, [items, baseUrl]);

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {onModeChange ? (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="text-xs text-[#475569]">
            Chế độ khổ in tem tài sản (<strong className="text-[#0F172A]">100% Offline QR</strong>):
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onModeChange('a4-grid')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'a4-grid'
                  ? 'bg-[#005A9C] text-white shadow-xs'
                  : 'border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]'
              }`}
            >
              Tờ A4 nhiều tem (Lưới 3×8)
            </button>
            <button
              type="button"
              onClick={() => onModeChange('thermal-50x30')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'thermal-50x30'
                  ? 'bg-[#005A9C] text-white shadow-xs'
                  : 'border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]'
              }`}
            >
              Tem nhiệt đơn (50×30mm)
            </button>
          </div>
        </div>
      ) : null}

      <div
        className={
          mode === 'a4-grid'
            ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'
            : 'flex flex-wrap items-center justify-center gap-4'
        }
      >
        {items.map((item) => {
          const dataUrl = qrMap[String(item.id)];
          return (
            <div
              key={item.id}
              className={`flex items-center gap-3 rounded-xl border-2 border-dashed border-[#005A9C]/50 bg-white p-3 shadow-xs ${
                mode === 'thermal-50x30' ? 'w-[250px]' : ''
              }`}
            >
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white p-1">
                {dataUrl ? (
                  <img
                    src={dataUrl}
                    alt={`Mã QR ${item.code}`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-[#64748B]">QR...</span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold tracking-wider text-[#00548F] uppercase">
                  {hospitalTitle} · PCNTT
                </p>
                <p className="mt-0.5 truncate text-xs font-extrabold text-[#0F172A] tabular-nums">
                  {item.code}
                </p>
                <p className="truncate text-[11px] font-medium text-[#475569]">{item.name}</p>
                {item.deptName ? (
                  <p className="mt-0.5 truncate text-[10px] font-semibold text-[#0B8A5C]">
                    {item.deptName}
                  </p>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default QrLabelPreview;
