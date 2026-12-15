"use client";

import { store } from "@/lib/store";
import { useStore } from "@/lib/hooks";
import { cn } from "@/lib/cn";

export function DeviceSelect({ className }: { className?: string }) {
  const devices = useStore((s) => s.devices);
  const deviceId = useStore((s) => s.deviceId);
  const source = useStore((s) => s.source);
  if (devices.length < 2) return null;
  return (
    <label className={cn("relative", className)}>
      <span className="sr-only">Cihaz seç</span>
      <select
        className="field !min-h-9 !rounded-full !py-1 pl-3 pr-8 text-sm"
        value={deviceId ?? ""}
        disabled={source === "demo" || devices.length < 2}
        onChange={(e) => store.selectDevice(e.target.value)}
      >
        {devices.map((d) => (
          <option key={d.deviceCode} value={d.deviceCode}>
            {d.name} ({d.deviceCode})
          </option>
        ))}
      </select>
    </label>
  );
}
