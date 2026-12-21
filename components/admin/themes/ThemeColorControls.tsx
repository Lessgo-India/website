'use client';

import { Download, Upload } from 'lucide-react';
import { useState } from 'react';
import { FeedbackText, type CardFeedback } from '@ui/admin/flights/flightsUi';
import { adminHint, adminSmallButton } from '@ui/admin/partners/partnerAdminUi';
import type { Pack, ScreenShades } from '@web/lib/adminThemesApi';
import { colorError, importThemeColors, SOLIDS, themeColorsJson, TINTS } from '@web/lib/adminThemesView';

const MAX_FILE_BYTES = 32 * 1024;

export function ColorFiles({
  pack,
  prepared,
  onChange,
  onReading,
}: {
  pack: Pack;
  prepared: Pack;
  onChange: (pack: Pack) => void;
  onReading: (reading: boolean) => void;
}) {
  const [feedback, setFeedback] = useState<CardFeedback | null>(null);

  function download() {
    const problem = colorError(prepared);
    if (problem) {
      setFeedback({ tone: 'error', text: problem });
      return;
    }
    const data = new Blob([themeColorsJson(prepared)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(data);
    link.download = 'lessgo-theme-colors.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function load(file: File) {
    if (!file.name.toLowerCase().endsWith('.json') || !file.size || file.size > MAX_FILE_BYTES) {
      setFeedback({ tone: 'error', text: 'Choose a nonempty .json file up to 32 KiB.' });
      return;
    }
    onReading(true);
    setFeedback(null);
    try {
      const next = importThemeColors(await file.text(), pack);
      onChange(next);
      setFeedback({
        tone: 'ok',
        text: 'Colors imported for all five screens in Day and Night. Review the draft before publishing.',
      });
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof Error ? error.message : 'Could not read the color file.' });
    } finally {
      onReading(false);
    }
  }

  return (
    <div className="space-y-2 rounded-md border border-line p-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={adminSmallButton} onClick={download}>
          <Download size={15} aria-hidden /> Download JSON
        </button>
        <label className={`${adminSmallButton} cursor-pointer focus-within:ring-2 focus-within:ring-profile`}>
          <Upload size={15} aria-hidden /> Import JSON
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void load(file);
            }}
          />
        </label>
      </div>
      <p className={adminHint}>
        Download the current colors as a template. Import replaces both palettes in this draft only. The launcher icon,
        artwork, dates and countries stay unchanged.
      </p>
      {feedback && (
        <div className="break-words">
          <FeedbackText feedback={feedback} />
        </div>
      )}
    </div>
  );
}

const LABELS = {
  bg: 'Background',
  bg2: 'Raised background',
  surface: 'Card surface',
  surface2: 'Secondary surface',
  ink: 'Main text',
  muted: 'Muted text',
  faint: 'Border',
  overlay: 'Overlay',
  glass: 'Glass',
  glassBorder: 'Glass border',
  glow: 'Glow',
  chipGlow: 'Chip tint',
};

export function ShadeEditor({
  shades,
  effective,
  onChange,
}: {
  shades: ScreenShades;
  effective: ScreenShades;
  onChange: (shades: ScreenShades) => void;
}) {
  return (
    <details className="col-span-2 border-t border-line pt-3">
      <summary className="cursor-pointer text-sm font-semibold">Screen shades</summary>
      <p className={adminHint}>
        Main and muted text adjust for readability. Keep backgrounds light in Day and dark in Night for status colors.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
        {SOLIDS.map((key) => (
          <label key={key} className="flex flex-wrap items-center gap-2">
            <input
              type="color"
              value={effective[key]}
              onChange={(event) => onChange({ ...shades, [key]: event.target.value })}
            />
            {LABELS[key]}
          </label>
        ))}
        {shades.grad.map((stop, index) => (
          <label key={index} className="flex flex-wrap items-center gap-2">
            <input
              type="color"
              value={stop}
              onChange={(event) => {
                const grad: ScreenShades['grad'] = [...shades.grad];
                grad[index] = event.target.value;
                onChange({ ...shades, grad });
              }}
            />
            Hero {index === 0 ? 'start' : 'end'}
          </label>
        ))}
        {TINTS.map((key) => {
          const value = shades[key];
          const opacity = parseInt(value.slice(7), 16);
          return (
            <div className="min-w-0 space-y-1" key={key}>
              <label className="flex flex-wrap items-center gap-2">
                <input
                  type="color"
                  value={value.slice(0, 7)}
                  onChange={(event) => onChange({ ...shades, [key]: event.target.value + value.slice(7) })}
                />
                {LABELS[key]}
              </label>
              <div className="flex items-center gap-2">
                <input
                  className="min-w-0 flex-1"
                  type="range"
                  min="0"
                  max="255"
                  aria-label={`${LABELS[key]} opacity`}
                  value={opacity}
                  aria-valuetext={`${Math.round((opacity / 255) * 100)}%`}
                  onChange={(event) =>
                    onChange({
                      ...shades,
                      [key]: value.slice(0, 7) + event.target.valueAsNumber.toString(16).padStart(2, '0'),
                    })
                  }
                />
                <span className="text-xs tabular-nums">{Math.round((opacity / 255) * 100)}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </details>
  );
}
