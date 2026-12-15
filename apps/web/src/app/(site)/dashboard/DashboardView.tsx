"use client";

import { useStore } from "@/lib/hooks";
import { SensorCard } from "@/components/dashboard/SensorCard";
import { ActiveAlerts, CalibrationPanel, DataQuality, DeviceHealth, RecentTable, StatusHeader } from "@/components/dashboard/Panels";
import { MainChart } from "@/components/charts/MainChart";
import { EmptyDevice } from "@/components/dashboard/EmptyStates";

export function DashboardView() {
  const hasEc = useStore((s) => s.readings.some((r) => r.ecUsCm !== null));
  const source = useStore((s) => s.source);
  const deviceId = useStore((s) => s.deviceId);
  const hasData = useStore((s) => s.latest !== null);
  const ready = useStore((s) => s.ready);

  // Veri hazır olana kadar tek bir iskelet gösterilir; içerik bir kerede yerleşir (düzen kayması olmaz)
  if (!ready)
    return (
      <div
        className="mx-auto flex min-h-[100svh] max-w-[1440px] flex-col gap-4 px-4 py-5 sm:px-6 sm:py-6"
        aria-busy="true"
        aria-label="Panel yükleniyor"
      >
        <div className="skeleton h-56 w-full sm:h-48" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="skeleton h-96" />
          <div className="skeleton hidden h-96 sm:block" />
          <div className="skeleton hidden h-96 lg:block" />
        </div>
      </div>
    );

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-5 sm:px-6 sm:py-6 lg:gap-5">
      <StatusHeader />
      {source === "real" && (!deviceId || !hasData) ? (
        <EmptyDevice />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="sensor-grid">
            <SensorCard parameter="temperature" />
            <SensorCard parameter="ph" />
            <SensorCard parameter="tds" />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)] lg:gap-5">
            <MainChart />
            <div className="flex min-w-0 flex-col gap-4">
              <ActiveAlerts />
              <DeviceHealth />
              {/* EC ayrı kartta: TDS ile karıştırılmaz; varsa gösterilir (üstteki düzeni kaydırmaz) */}
              {hasEc && <SensorCard parameter="ec" />}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] lg:gap-5 [&>*]:min-w-0">
            <RecentTable />
            <CalibrationPanel />
            <DataQuality />
          </div>
        </>
      )}
    </div>
  );
}
