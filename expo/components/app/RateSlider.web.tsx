import { useRef } from "react";
import type { RateSliderProps } from "./RateSlider";
import { makeRateStepFeedback } from "@/lib/rate-slider";
import { useAppColorScheme, useThemeColors } from "@/lib/theme";

/** RN web preview and mobile-web use the accessible native range control. */
export function RateSlider({label,value,onChange,disabled=false}: RateSliderProps) {
  const colors = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const touch = useRef(false);
  const previous = useRef(value);
  const feedback = useRef(makeRateStepFeedback(() => {
    if (touch.current && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(8);
  }));
  previous.current = value;
  return <>
    <style>{`
      .camp-rate-slider { appearance:none;-webkit-appearance:none; width:100%;height:46px;margin:0;cursor:pointer;touch-action:pan-y; border:none; }
      .camp-rate-slider::-webkit-slider-runnable-track { height:8px;border-radius:999px;background:transparent; }
      .camp-rate-slider::-webkit-slider-thumb { appearance:none;-webkit-appearance:none;width:28px;height:28px;border-radius:50%;background:#fff;border:1px solid #d9d6df;box-shadow:0 2px 5px rgba(0,0,0,.14);margin-top:-10px; }
      .camp-rate-slider::-moz-range-track { height:8px;border-radius:999px;background:transparent; }
      .camp-rate-slider::-moz-range-thumb { width:28px;height:28px;border-radius:50%;background:#fff;border:1px solid #d9d6df;box-shadow:0 2px 5px rgba(0,0,0,.14); }
      .camp-rate-slider:focus-visible { outline:2px solid currentColor; outline-offset:2px;border-radius:9px; }
      .camp-rate-slider:disabled { opacity:.45;cursor:default; }
    `}</style>
    <input className="camp-rate-slider" type="range" min={0} max={100} step={1}
      value={value} disabled={disabled} aria-label={label} aria-valuetext={`${value}%`}
      onPointerDown={e => { touch.current = e.pointerType === "touch"; }}
      onPointerUp={() => { touch.current = false; }} onPointerCancel={() => { touch.current = false; }}
      onChange={e => {
        const next = Number(e.currentTarget.value), before = previous.current;
        if (next === before) return;
        previous.current = next;
        onChange(next);
        feedback.current(before,next);
      }}
      style={{ background: `linear-gradient(to right,${colors.primary} 0%,${colors.primary} ${value}%,${dark?"#514b59":"#ddd9e3"} ${value}%,${dark?"#514b59":"#ddd9e3"} 100%) center / calc(100% - 28px) 8px no-repeat`, color: colors.primary, borderRadius: 9 }}
    />
  </>;
}
