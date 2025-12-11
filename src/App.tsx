import { useState, useEffect } from "react";
import { Button } from "./components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "./components/ui/card";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import {
  Play,
  Pause,
  Square,
  Settings as SettingsIcon,
  Calendar,
  Plus,
  Trash2,
  FileText,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

const STORAGE_KEY = "locksmith-tracker-v1";

const initialActivityTypes = [
  { id: "dilna", name: "Dílna", defaultHourlyRate: 250 },
  { id: "montaz", name: "Montáž", defaultHourlyRate: 350 },
  { id: "cesta", name: "Cesta", defaultHourlyRate: 0 },
  { id: "pauza", name: "Pauza", defaultHourlyRate: 0 },
];

const defaultSettings = {
  defaultKmRate: 5,
  roundingMinutes: 1,
};

function uid() {
  return (
    Math.random().toString(36).slice(2) + Date.now().toString(36)
  ).toUpperCase();
}

function getTodayDateKey() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getMonthKeyFromDateKey(dateKey: string) {
  return dateKey.slice(0, 7);
}

function getMonthLabel(monthKey: string) {
  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr) - 1;
  const d = new Date(year, month, 1);
  return d.toLocaleDateString("cs-CZ", { month: "long", year: "numeric" });
}

function formatDateLabel(dateKey: string) {
  const [yearStr, monthStr, dayStr] = dateKey.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr) - 1;
  const day = Number(dayStr);
  const d = new Date(year, month, day);
  return d.toLocaleDateString("cs-CZ", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });
}

function formatTimeFromISO(iso: string | null) {
  if (!iso) return "--:--";
  const d = new Date(iso);
  return d.toLocaleTimeString("cs-CZ", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildISOFromDateAndTime(dateKey: string, timeStr: string | null) {
  if (!timeStr) return null;
  return new Date(`${dateKey}T${timeStr}:00`).toISOString();
}

function diffMinutes(startISO: string | null, endISO: string | null) {
  if (!startISO || !endISO) return 0;
  const start = new Date(startISO).getTime();
  const end = new Date(endISO).getTime();
  const diff = (end - start) / 60000;
  return diff < 0 ? 0 : diff;
}

function roundMinutes(minutes: number, step: number) {
  if (!step || step <= 1) return minutes;
  return Math.ceil(minutes / step) * step;
}

function loadInitialData() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        activityTypes: initialActivityTypes,
        settings: defaultSettings,
        dayRecords: {},
      };
    }
    const parsed = JSON.parse(raw);
    return {
      activityTypes: parsed.activityTypes || initialActivityTypes,
      settings: { ...defaultSettings, ...(parsed.settings || {}) },
      dayRecords: parsed.dayRecords || {},
    };
  } catch (e) {
    console.error("Failed to load data", e);
    return {
      activityTypes: initialActivityTypes,
      settings: defaultSettings,
      dayRecords: {},
    };
  }
}

function saveData(data: any) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error("Failed to save data", e);
  }
}

function getActivityType(activityTypes: any[], id: string) {
  return activityTypes.find((t) => t.id === id) || null;
}

function isPauzaType(activityTypes: any[], id: string) {
  const t = getActivityType(activityTypes, id);
  if (!t) return false;
  return t.name.toLowerCase().includes("pauza");
}

function ensureDayRecord(dayRecords: any, dateKey: string) {
  const existing = dayRecords[dateKey];
  if (existing) return existing;
  return {
    date: dateKey,
    segments: [],
    materials: [],
    kms: [],
    note: "",
  };
}

function calculateDaySummary(
  dayRecord: any,
  activityTypes: any[],
  settings: any,
  nowDate: Date
) {
  if (!dayRecord) {
    return {
      totalMinutes: 0,
      paidMinutes: 0,
      paidAmount: 0,
      materialTotal: 0,
      kmTotal: 0,
      grandTotal: 0,
      perActivity: {},
    };
  }

  const rounding = settings.roundingMinutes || 1;
  let totalMinutes = 0;
  let paidMinutes = 0;
  let paidAmount = 0;
  const perActivity: Record<string, { minutes: number; amount: number; name: string }> = {};
  const nowISO = nowDate.toISOString();

  for (const seg of dayRecord.segments || []) {
    const at = getActivityType(activityTypes, seg.activityTypeId);
    const isPauza = isPauzaType(activityTypes, seg.activityTypeId);
    const endISO = seg.end || nowISO;
    const minutes = diffMinutes(seg.start, endISO);
    const rounded = roundMinutes(minutes, rounding);

    totalMinutes += rounded;

    if (!isPauza && seg.hourlyRate > 0) {
      paidMinutes += rounded;
      const hours = rounded / 60;
      const amount = hours * seg.hourlyRate;
      paidAmount += amount;

      if (at) {
        if (!perActivity[at.id]) {
          perActivity[at.id] = { minutes: 0, amount: 0, name: at.name };
        }
        perActivity[at.id].minutes += rounded;
        perActivity[at.id].amount += amount;
      }
    }
  }

  const materialTotal = (dayRecord.materials || []).reduce(
    (sum: number, m: any) => sum + (Number(m.price) || 0),
    0
  );

  const kmTotal = (dayRecord.kms || []).reduce((sum: number, k: any) => {
    const km = Number(k.km) || 0;
    const rate = Number(k.ratePerKm) || 0;
    return sum + km * rate;
  }, 0);

  const grandTotal = paidAmount + materialTotal + kmTotal;

  return {
    totalMinutes,
    paidMinutes,
    paidAmount,
    materialTotal,
    kmTotal,
    grandTotal,
    perActivity,
  };
}

function getDaysForMonth(dayRecords: any, monthKey: string) {
  const days = Object.values(dayRecords || {}) as any[];
  return days
    .filter((d) => (d as any).date && (d as any).date.startsWith(monthKey))
    .sort((a: any, b: any) => (a.date < b.date ? -1 : 1));
}

function calculateMonthSummary(
  days: any[],
  activityTypes: any[],
  settings: any
) {
  const now = new Date();
  let totalMinutes = 0;
  let paidMinutes = 0;
  let paidAmount = 0;
  let materialTotal = 0;
  let kmTotal = 0;

  for (const day of days) {
    const sum = calculateDaySummary(day, activityTypes, settings, now);
    totalMinutes += sum.totalMinutes;
    paidMinutes += sum.paidMinutes;
    paidAmount += sum.paidAmount;
    materialTotal += sum.materialTotal;
    kmTotal += sum.kmTotal;
  }

  const grandTotal = paidAmount + materialTotal + kmTotal;

  return {
    totalMinutes,
    paidMinutes,
    paidAmount,
    materialTotal,
    kmTotal,
    grandTotal,
  };
}

function minutesToHoursString(minutes: number) {
  const hours = minutes / 60;
  return hours.toFixed(2);
}

// jednoduché interní "testy" pomocných funkcí
function runInternalTests() {
  console.assert(roundMinutes(10, 5) === 10, "roundMinutes 10/5");
  console.assert(roundMinutes(11, 5) === 15, "roundMinutes 11/5");
  console.assert(minutesToHoursString(90) === "1.50", "minutesToHoursString 90");
}

runInternalTests();

export default function App() {
  const [data, setData] = useState(loadInitialData);
  const [currentDate, setCurrentDate] = useState(getTodayDateKey);
  const [currentMonth, setCurrentMonth] = useState(() =>
    getMonthKeyFromDateKey(getTodayDateKey())
  );
  const [now, setNow] = useState(() => new Date());
  const [showSettings, setShowSettings] = useState(false);
  const [activitySelectionOpen, setActivitySelectionOpen] = useState(false);
  const [activitySelectionMode, setActivitySelectionMode] = useState<
    "start" | "change" | "pause"
  >("start");
  const [pauseReason, setPauseReason] = useState("");
  const [materialLabel, setMaterialLabel] = useState("");
  const [materialPrice, setMaterialPrice] = useState("");
  const [kmValue, setKmValue] = useState("");
  const [kmRate, setKmRate] = useState(String(data.settings.defaultKmRate));

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    saveData(data);
  }, [data]);

  useEffect(() => {
    setKmRate(String(data.settings.defaultKmRate));
  }, [data.settings.defaultKmRate]);

  function updateData(updater: any) {
    setData((prev: any) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      return { ...next };
    });
  }

  function upsertDay(dateKey: string, updater: (day: any) => any) {
    updateData((prev: any) => {
      const existing = ensureDayRecord(prev.dayRecords, dateKey);
      const updatedDay = updater({
        ...existing,
        segments: [...(existing.segments || [])],
        materials: [...(existing.materials || [])],
        kms: [...(existing.kms || [])],
      });
      return {
        ...prev,
        dayRecords: {
          ...prev.dayRecords,
          [dateKey]: updatedDay,
        },
      };
    });
  }

  function handleAddActivityType() {
    const id = uid();
    updateData((prev: any) => ({
      ...prev,
      activityTypes: [
        ...prev.activityTypes,
        { id, name: "Nová činnost", defaultHourlyRate: 0 },
      ],
    }));
  }

  function handleUpdateActivityType(id: string, patch: any) {
    updateData((prev: any) => ({
      ...prev,
      activityTypes: prev.activityTypes.map((t: any) =>
        t.id === id ? { ...t, ...patch } : t
      ),
    }));
  }

  function handleDeleteActivityType(id: string) {
    updateData((prev: any) => ({
      ...prev,
      activityTypes: prev.activityTypes.filter((t: any) => t.id !== id),
    }));
  }

  function getRunningSegment(day: any) {
    return (day.segments || []).find((s: any) => !s.end) || null;
  }

  function startSegment(activityTypeId: string) {
    setActivitySelectionOpen(false);
    const type = getActivityType(data.activityTypes, activityTypeId);
    const rate = type ? type.defaultHourlyRate : 0;
    const nowISO = new Date().toISOString();

    upsertDay(currentDate, (day) => {
      const segments = [...day.segments];
      const running = segments.find((s: any) => !s.end);
      if (running) {
        running.end = nowISO;
      }
      segments.push({
        id: uid(),
        activityTypeId,
        start: nowISO,
        end: null,
        hourlyRate: rate,
        note: "",
      });
      return { ...day, segments };
    });
  }

  function startPauseSegment() {
    setActivitySelectionOpen(false);
    const pauzaType =
      data.activityTypes.find((t: any) =>
        t.name.toLowerCase().includes("pauza")
      ) ||
      data.activityTypes.find((t: any) => t.id === "pauza") || {
        id: "pauza",
        name: "Pauza",
        defaultHourlyRate: 0,
      };

    if (!data.activityTypes.find((t: any) => t.id === pauzaType.id)) {
      updateData((prev: any) => ({
        ...prev,
        activityTypes: [...prev.activityTypes, pauzaType],
      }));
    }

    const nowISO = new Date().toISOString();

    upsertDay(currentDate, (day) => {
      const segments = [...day.segments];
      const running = segments.find((s: any) => !s.end);
      if (running) {
        running.end = nowISO;
      }
      segments.push({
        id: uid(),
        activityTypeId: pauzaType.id,
        start: nowISO,
        end: null,
        hourlyRate: 0,
        note: pauseReason || "Pauza",
      });
      return { ...day, segments };
    });

    setPauseReason("");
  }

  function stopCurrentSegment() {
    const nowISO = new Date().toISOString();
    upsertDay(currentDate, (day) => {
      const segments = [...day.segments];
      const running = segments.find((s: any) => !s.end);
      if (running) {
        running.end = nowISO;
      }
      return { ...day, segments };
    });
  }

  function resumeFromPause() {
    const nowISO = new Date().toISOString();
    upsertDay(currentDate, (day) => {
      const segments = [...day.segments];
      const running = segments.find((s: any) => !s.end);
      if (!running) return day;

      running.end = nowISO;

      const runningIndex = segments.findIndex((s: any) => s.id === running.id);
      let lastWork: any = null;
      for (let i = runningIndex - 1; i >= 0; i -= 1) {
        if (!isPauzaType(data.activityTypes, segments[i].activityTypeId)) {
          lastWork = segments[i];
          break;
        }
      }
      if (!lastWork) {
        for (let i = segments.length - 1; i >= 0; i -= 1) {
          if (!isPauzaType(data.activityTypes, segments[i].activityTypeId)) {
            lastWork = segments[i];
            break;
          }
        }
      }
      if (!lastWork) {
        return { ...day, segments };
      }
      segments.push({
        id: uid(),
        activityTypeId: lastWork.activityTypeId,
        start: nowISO,
        end: null,
        hourlyRate: lastWork.hourlyRate,
        note: lastWork.note || "",
      });
      return { ...day, segments };
    });
  }

  function handleChangeSegmentTime(
    segId: string,
    field: "start" | "end",
    timeStr: string
  ) {
    upsertDay(currentDate, (day) => {
      const segments = [...day.segments];
      const idx = segments.findIndex((s: any) => s.id === segId);
      if (idx === -1) return day;

      const dateKey = day.date;
      const current = { ...segments[idx] };

      if (field === "start") {
        if (!timeStr) return day;
        const newStartISO = buildISOFromDateAndTime(dateKey, timeStr);
        if (!newStartISO) return day;

        const hasEnd = !!current.end;
        const durationMinutes = hasEnd
          ? diffMinutes(current.start, current.end)
          : 0;

        current.start = newStartISO;
        if (hasEnd) {
          const startTime = new Date(newStartISO).getTime();
          const endTime = startTime + durationMinutes * 60000;
          current.end = new Date(endTime).toISOString();
        }

        segments[idx] = current;

        if (idx > 0) {
          const prev = { ...segments[idx - 1] };
          prev.end = newStartISO;
          segments[idx - 1] = prev;
        }

        return { ...day, segments };
      }

      if (field === "end") {
        const newEndISO = timeStr
          ? buildISOFromDateAndTime(dateKey, timeStr)
          : null;
        current.end = newEndISO;
        segments[idx] = current;

        let cursor = newEndISO;
        for (let i = idx + 1; i < segments.length && cursor; i += 1) {
          const seg = { ...segments[i] };
          const hasEnd = !!seg.end;
          const durationMinutes = hasEnd
            ? diffMinutes(seg.start, seg.end)
            : 0;

          seg.start = cursor;
          if (hasEnd) {
            const startTime = new Date(seg.start).getTime();
            const endTime = startTime + durationMinutes * 60000;
            seg.end = new Date(endTime).toISOString();
            cursor = seg.end;
          } else {
            cursor = seg.start;
          }

          segments[i] = seg;
        }

        return { ...day, segments };
      }

      return day;
    });
  }

  function handleChangeSegmentRate(segId: string, rateStr: string) {
    upsertDay(currentDate, (day) => {
      const raw = Number(rateStr);
      const rate = Number.isNaN(raw) ? 0 : Math.max(0, raw);
      const segments = day.segments.map((s: any) =>
        s.id === segId ? { ...s, hourlyRate: rate } : s
      );
      return { ...day, segments };
    });
  }

  function handleChangeSegmentNote(segId: string, note: string) {
    upsertDay(currentDate, (day) => {
      const segments = day.segments.map((s: any) =>
        s.id === segId ? { ...s, note } : s
      );
      return { ...day, segments };
    });
  }

  function handleDeleteSegment(segId: string) {
    upsertDay(currentDate, (day) => {
      const segments = day.segments.filter((s: any) => s.id !== segId);
      return { ...day, segments };
    });
  }

  function handleAddMaterial(label: string, priceStr: string) {
    const raw = Number(priceStr);
    const price = Number.isNaN(raw) ? 0 : Math.max(0, raw);
    if (!label && !price) return;
    upsertDay(currentDate, (day) => {
      const materials = [
        ...day.materials,
        { id: uid(), label: label || "Materiál", price },
      ];
      return { ...day, materials };
    });
  }

  function handleUpdateMaterial(id: string, patch: any) {
    upsertDay(currentDate, (day) => {
      const materials = day.materials.map((m: any) => {
        if (m.id !== id) return m;
        const updated = { ...m, ...patch };
        if (typeof updated.price === "number") {
          updated.price = Math.max(0, updated.price || 0);
        }
        return updated;
      });
      return { ...day, materials };
    });
  }

  function handleDeleteMaterial(id: string) {
    upsertDay(currentDate, (day) => {
      const materials = day.materials.filter((m: any) => m.id !== id);
      return { ...day, materials };
    });
  }

  function handleAddKm(kmStr: string, rateStr: string) {
    const rawKm = Number(kmStr);
    const km = Number.isNaN(rawKm) ? 0 : Math.max(0, rawKm);
    const rawRate = Number(rateStr);
    const rate = Number.isNaN(rawRate)
      ? Math.max(0, data.settings.defaultKmRate || 0)
      : Math.max(0, rawRate);
    if (!km) return;
    upsertDay(currentDate, (day) => {
      const kms = [...day.kms, { id: uid(), km, ratePerKm: rate }];
      return { ...day, kms };
    });
    setKmValue("");
  }

  function handleUpdateKm(id: string, patch: any) {
    upsertDay(currentDate, (day) => {
      const kms = day.kms.map((k: any) => {
        if (k.id !== id) return k;
        const updated = { ...k, ...patch };
        if (typeof updated.km === "number") {
          updated.km = Math.max(0, updated.km || 0);
        }
        if (typeof updated.ratePerKm === "number") {
          updated.ratePerKm = Math.max(0, updated.ratePerKm || 0);
        }
        return updated;
      });
      return { ...day, kms };
    });
  }

  function handleDeleteKm(id: string) {
    upsertDay(currentDate, (day) => {
      const kms = day.kms.filter((k: any) => k.id !== id);
      return { ...day, kms };
    });
  }

  function handleExportBackup() {
    const backup = {
      activityTypes: data.activityTypes,
      settings: data.settings,
      dayRecords: data.dayRecords,
      version: 1,
      exportedAt: new Date().toISOString(),
    };
    try {
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `zamecnik-backup-${getTodayDateKey()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Failed to export backup", e);
    }
  }

  function handleImportBackupObject(obj: any) {
    if (!obj || typeof obj !== "object") return;
    updateData((prev: any) => ({
      activityTypes: Array.isArray(obj.activityTypes)
        ? obj.activityTypes
        : prev.activityTypes,
      settings: {
        ...prev.settings,
        ...(obj.settings && typeof obj.settings === "object"
          ? obj.settings
          : {}),
      },
      dayRecords:
        obj.dayRecords && typeof obj.dayRecords === "object"
          ? obj.dayRecords
          : prev.dayRecords,
    }));
  }

  function handleChangeDay(offset: number) {
    const [yearStr, monthStr, dayStr] = currentDate.split("-");
    const baseDate = new Date(
      Number(yearStr),
      Number(monthStr) - 1,
      Number(dayStr) + offset
    );
    const year = baseDate.getFullYear();
    const month = String(baseDate.getMonth() + 1).padStart(2, "0");
    const day = String(baseDate.getDate()).padStart(2, "0");
    const newDateKey = `${year}-${month}-${day}`;
    setCurrentDate(newDateKey);
    setCurrentMonth(getMonthKeyFromDateKey(newDateKey));
  }

  function handleChangeMonth(offset: number) {
    const [yearStr, monthStr] = currentMonth.split("-");
    let year = Number(yearStr);
    let month = Number(monthStr) - 1 + offset;
    if (month < 0) {
      month += 12;
      year -= 1;
    }
    if (month > 11) {
      month -= 12;
      year += 1;
    }
    const newMonthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
    setCurrentMonth(newMonthKey);
    const todayKey = getTodayDateKey();
    const newMonthDays = getDaysForMonth(data.dayRecords, newMonthKey);
    if (todayKey.startsWith(newMonthKey)) {
      setCurrentDate(todayKey);
    } else if (newMonthDays.length > 0) {
      setCurrentDate(newMonthDays[0].date);
    } else {
      const firstDay = `${newMonthKey}-01`;
      setCurrentDate(firstDay);
    }
  }

  function handleGoToToday() {
    const todayKey = getTodayDateKey();
    setCurrentDate(todayKey);
    setCurrentMonth(getMonthKeyFromDateKey(todayKey));
  }

  function handleExportDayForPrint() {
    const day = ensureDayRecord(data.dayRecords, currentDate);
    const summary = calculateDaySummary(
      day,
      data.activityTypes,
      data.settings,
      now
    );

    const win = window.open("", "_blank");
    if (!win) return;

    const rowsSegments = (day.segments || [])
      .map((seg: any) => {
        const at = getActivityType(data.activityTypes, seg.activityTypeId);
        const name = at ? at.name : "Činnost";
        const start = formatTimeFromISO(seg.start);
        const end = formatTimeFromISO(seg.end);
        const mins = diffMinutes(
          seg.start,
          seg.end || now.toISOString()
        );
        const hours = (mins / 60).toFixed(2);
        const amount = ((mins / 60) * seg.hourlyRate).toFixed(0);
        return `<tr><td>${start} - ${end}</td><td>${name}</td><td>${hours}</td><td>${seg.hourlyRate}</td><td>${amount}</td></tr>`;
      })
      .join("");

    const rowsMat = (day.materials || [])
      .map(
        (m: any) =>
          `<tr><td>${m.label}</td><td>${(Number(m.price) || 0).toFixed(
            0
          )}</td></tr>`
      )
      .join("");

    const rowsKm = (day.kms || [])
      .map(
        (k: any) =>
          `<tr><td>${k.km}</td><td>${k.ratePerKm}</td><td>${(
            (Number(k.km) || 0) * (Number(k.ratePerKm) || 0)
          ).toFixed(0)}</td></tr>`
      )
      .join("");

    const html = `<!DOCTYPE html>
<html lang="cs">
<head>
<meta charSet="utf-8" />
<title>Souhrn dne ${currentDate}</title>
<style>
body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 16px; }
 table { border-collapse: collapse; width: 100%; margin-bottom: 16px; }
 th, td { border: 1px solid #ccc; padding: 4px 8px; font-size: 12px; }
 th { background: #eee; }
 h1 { font-size: 18px; margin-bottom: 8px; }
 h2 { font-size: 14px; margin: 12px 0 4px; }
</style>
</head>
<body>
<h1>Souhrn dne ${currentDate}</h1>
<p>Účtované hodiny: ${minutesToHoursString(
      summary.paidMinutes
    )} h, práce: ${summary.paidAmount.toFixed(
      0
    )} Kč, materiál: ${summary.materialTotal.toFixed(
      0
    )} Kč, km: ${summary.kmTotal.toFixed(0)} Kč, CELKEM: ${summary.grandTotal.toFixed(
      0
    )} Kč</p>
<h2>Časové úseky</h2>
<table>
<thead><tr><th>Čas</th><th>Činnost</th><th>Hodin</th><th>Sazba</th><th>Částka</th></tr></thead>
<tbody>${rowsSegments}</tbody>
</table>
<h2>Materiál</h2>
<table>
<thead><tr><th>Položka</th><th>Částka</th></tr></thead>
<tbody>${rowsMat}</tbody>
</table>
<h2>Kilometry</h2>
<table>
<thead><tr><th>Km</th><th>Kč/km</th><th>Částka</th></tr></thead>
<tbody>${rowsKm}</tbody>
</table>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  const dayRecord = ensureDayRecord(data.dayRecords, currentDate);
  const monthDays = getDaysForMonth(data.dayRecords, currentMonth);
  const monthSummary = calculateMonthSummary(
    monthDays,
    data.activityTypes,
    data.settings
  );
  const runningSegment = getRunningSegment(dayRecord);
  const runningIsPause = runningSegment
    ? isPauzaType(data.activityTypes, runningSegment.activityTypeId)
    : false;
  const daySummary = calculateDaySummary(
    dayRecord,
    data.activityTypes,
    data.settings,
    now
  );
  const hasSegments = (dayRecord.segments || []).length > 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-emerald-400" />
            <div>
              <div className="font-semibold">Zámečnický časovač</div>
              <div className="text-xs text-slate-200">
                Evidence času, materiálu a kilometrů
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800"
              onClick={() => setShowSettings(true)}
            >
              <SettingsIcon className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800"
              onClick={() => handleChangeMonth(-1)}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <div className="text-lg font-semibold text-slate-100">
              {getMonthLabel(currentMonth)}
            </div>
            <Button
              variant="outline"
              size="icon"
              className="border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800"
              onClick={() => handleChangeMonth(1)}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-emerald-400"
              onClick={handleGoToToday}
            >
              Dnes
            </Button>
          </div>

          <div className="flex flex-wrap gap-3 text-xs md:text-sm">
            <SummaryPill
              label="Hodin celkem"
              value={`${minutesToHoursString(monthSummary.totalMinutes)} h`}
            />
            <SummaryPill
              label="Účtované hodiny"
              value={`${minutesToHoursString(monthSummary.paidMinutes)} h`}
            />
            <SummaryPill
              label="Práce"
              value={`${monthSummary.paidAmount.toFixed(0)} Kč`}
            />
            <SummaryPill
              label="Materiál"
              value={`${monthSummary.materialTotal.toFixed(0)} Kč`}
            />
            <SummaryPill
              label="Kilometry"
              value={`${monthSummary.kmTotal.toFixed(0)} Kč`}
            />
            <SummaryPill
              label="CELKEM"
              highlighted
              value={`${monthSummary.grandTotal.toFixed(0)} Kč`}
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-[1.8fr,1.2fr]">
          <div className="space-y-4">
            <Card className="bg-slate-900 border-slate-800 text-slate-100">
              <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-slate-200 hover:text-emerald-400"
                        onClick={() => handleChangeDay(-1)}
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </Button>
                      <span>{formatDateLabel(currentDate)}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-slate-200 hover:text-emerald-400"
                        onClick={() => handleChangeDay(1)}
                      >
                        <ChevronRight className="w-4 h-4" />
                      </Button>
                    </div>
                    {currentDate === getTodayDateKey() && (
                      <span className="text-xs text-emerald-400 border border-emerald-500/40 px-1.5 py-0.5 rounded-full">
                        Dnes
                      </span>
                    )}
                  </CardTitle>
                  <div className="text-xs text-slate-200 mt-1">
                    {minutesToHoursString(daySummary.paidMinutes)} h účtovaných ·{" "}
                    {daySummary.paidAmount.toFixed(0)} Kč práce ·{" "}
                    {(daySummary.materialTotal + daySummary.kmTotal).toFixed(0)} Kč materiál + km
                  </div>
                </div>
                <CurrentTimer
                  runningSegment={runningSegment}
                  activityTypes={data.activityTypes}
                  now={now}
                />
              </CardHeader>

              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {!runningSegment ? (
                    <Button
                      size="sm"
                      className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 flex items-center gap-2"
                      onClick={() => {
                        setActivitySelectionMode("start");
                        setActivitySelectionOpen(true);
                      }}
                    >
                      <Play className="w-4 h-4" />
                      Start činnosti
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className="bg-rose-500 hover:bg-rose-600 text-slate-950 flex items-center gap-2"
                      onClick={stopCurrentSegment}
                    >
                      <Square className="w-4 h-4" />
                      Ukončit úsek
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="ghost"
                    className="border border-slate-700 bg-slate-900 text-slate-100 flex items-center gap-2"
                    onClick={() => {
                      setActivitySelectionMode("change");
                      setActivitySelectionOpen(true);
                    }}
                  >
                    <Play className="w-4 h-4" />
                    Změnit činnost
                  </Button>

                  {!runningIsPause ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="border border-slate-700 bg-slate-900 text-slate-100 flex items-center gap-2"
                      onClick={() => {
                        setActivitySelectionMode("pause");
                        setActivitySelectionOpen(true);
                      }}
                    >
                      <Pause className="w-4 h-4" />
                      Pauza
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 flex items-center gap-2"
                      onClick={resumeFromPause}
                    >
                      <Play className="w-4 h-4" />
                      Pokračovat
                    </Button>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300 uppercase tracking-wide">
                    Časové úseky
                  </div>
                  {!hasSegments && (
                    <div className="text-xs text-slate-300">
                      Zatím žádné úseky. Začni směnu tlačítkem "Start činnosti".
                    </div>
                  )}
                  {dayRecord.segments.map((seg: any) => (
                    <SegmentRow
                      key={seg.id}
                      segment={seg}
                      activityTypes={data.activityTypes}
                      now={now}
                      onChangeTime={handleChangeSegmentTime}
                      onChangeRate={handleChangeSegmentRate}
                      onChangeNote={handleChangeSegmentNote}
                      onDelete={handleDeleteSegment}
                    />
                  ))}
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-3 md:grid-cols-2">
              <Card className="bg-slate-900 border-slate-800 text-slate-100">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Plus className="w-4 h-4 text-emerald-400" />
                    Materiál
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-col gap-2">
                    <Input
                      placeholder="Např. zámek, šrouby..."
                      value={materialLabel}
                      onChange={(e) => setMaterialLabel(e.target.value)}
                      className="bg-slate-900/60 border-slate-700 text-slate-100 text-xs"
                    />
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={0}
                        placeholder="Cena v Kč"
                        value={materialPrice}
                        onChange={(e) => setMaterialPrice(e.target.value)}
                        className="bg-slate-900/60 border-slate-700 text-slate-100 text-xs w-28"
                      />
                      <Button
                        size="sm"
                        className="bg-emerald-500 hover:bg-emerald-600 text-slate-950"
                        onClick={() => {
                          handleAddMaterial(materialLabel, materialPrice);
                          setMaterialLabel("");
                          setMaterialPrice("");
                        }}
                      >
                        Přidat
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1 max-h-40 overflow-auto pr-1 custom-scrollbar">
                    {(dayRecord.materials || []).length === 0 && (
                      <div className="text-xs text-slate-300">
                        Žádný materiál zatím nepřidán.
                      </div>
                    )}
                    {dayRecord.materials.map((m: any) => (
                      <div
                        key={m.id}
                        className="flex items-center gap-2 text-xs border border-slate-800 rounded-md px-2 py-1 bg-slate-900/80"
                      >
                        <Input
                          value={m.label}
                          onChange={(e) =>
                            handleUpdateMaterial(m.id, {
                              label: e.target.value,
                            })
                          }
                          className="bg-transparent border-none h-7 px-1 text-slate-100 flex-1 text-xs"
                        />
                        <div className="flex items-center gap-1">
                          <Input
                            type="number"
                            min={0}
                            value={m.price}
                            onChange={(e) =>
                              handleUpdateMaterial(m.id, {
                                price: Number(e.target.value) || 0,
                              })
                            }
                            className="bg-slate-950/60 border-slate-700 h-7 w-20 text-xs text-slate-100"
                          />
                          <span className="text-[10px] text-slate-300">Kč</span>
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-slate-400 hover:text-rose-400"
                          onClick={() => handleDeleteMaterial(m.id)}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    ))}
                  </div>

                  <div className="text-xs text-slate-200 font-semibold flex justify-between">
                    <span>Součet materiálu</span>
                    <span>{daySummary.materialTotal.toFixed(0)} Kč</span>
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-slate-900 border-slate-800 text-slate-100">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Plus className="w-4 h-4 text-emerald-400" />
                    Kilometry
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <div className="flex flex-col gap-1">
                        <Label className="text-[11px] text-slate-300">
                          Najeto km
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          placeholder="Např. 25"
                          value={kmValue}
                          onChange={(e) => setKmValue(e.target.value)}
                          className="bg-slate-900/60 border-slate-700 text-slate-100 text-xs w-24"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label className="text-[11px] text-slate-300">
                          Kč/km
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          value={kmRate}
                          onChange={(e) => setKmRate(e.target.value)}
                          className="bg-slate-900/60 border-slate-700 text-slate-100 text-xs w-24"
                        />
                      </div>
                      <Button
                        size="sm"
                        className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 mt-5"
                        onClick={() => handleAddKm(kmValue, kmRate)}
                      >
                        Přidat
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1 max-h-40 overflow-auto pr-1 custom-scrollbar">
                    {(dayRecord.kms || []).length === 0 && (
                      <div className="text-xs text-slate-300">
                        Žádné kilometry zatím nepřidány.
                      </div>
                    )}
                    {dayRecord.kms.map((k: any) => {
                      const amount = (Number(k.km) || 0) * (Number(k.ratePerKm) || 0);
                      return (
                        <div
                          key={k.id}
                          className="flex items-center gap-2 text-xs border border-slate-800 rounded-md px-2 py-1 bg-slate-900/80"
                        >
                          <div className="flex items-center gap-1">
                            <Input
                              type="number"
                              min={0}
                              value={k.km}
                              onChange={(e) =>
                                handleUpdateKm(k.id, {
                                  km: Number(e.target.value) || 0,
                                })
                              }
                              className="bg-slate-950/60 border-slate-700 h-7 w-20 text-xs text-slate-100"
                            />
                            <span className="text-[10px] text-slate-300">km</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <Input
                              type="number"
                              min={0}
                              value={k.ratePerKm}
                              onChange={(e) =>
                                handleUpdateKm(k.id, {
                                  ratePerKm: Number(e.target.value) || 0,
                                })
                              }
                              className="bg-slate-950/60 border-slate-700 h-7 w-20 text-xs text-slate-100"
                            />
                            <span className="text-[10px] text-slate-300">Kč/km</span>
                          </div>
                          <div className="flex-1 text-right text-[11px] text-slate-200">
                            {amount.toFixed(0)} Kč
                          </div>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-slate-400 hover:text-rose-400"
                            onClick={() => handleDeleteKm(k.id)}
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="text-xs text-slate-200 font-semibold flex justify-between">
                    <span>Součet km</span>
                    <span>{daySummary.kmTotal.toFixed(0)} Kč</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          <div className="space-y-3">
            <Card className="bg-slate-900 border-slate-800 text-slate-100">
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <CardTitle className="text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-emerald-400" />
                  Přehled dne
                </CardTitle>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 text-[11px] h-7 px-2"
                  onClick={handleExportDayForPrint}
                >
                  <FileText className="w-3 h-3 mr-1" />
                  Export pro tisk
                </Button>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span>Účtované hodiny</span>
                  <span>{minutesToHoursString(daySummary.paidMinutes)} h</span>
                </div>
                <div className="flex justify-between">
                  <span>Práce</span>
                  <span>{daySummary.paidAmount.toFixed(0)} Kč</span>
                </div>
                <div className="flex justify-between">
                  <span>Materiál</span>
                  <span>{daySummary.materialTotal.toFixed(0)} Kč</span>
                </div>
                <div className="flex justify-between">
                  <span>Kilometry</span>
                  <span>{daySummary.kmTotal.toFixed(0)} Kč</span>
                </div>
                <div className="flex justify-between font-semibold border-t border-slate-800 pt-2 mt-1">
                  <span>CELKEM</span>
                  <span>{daySummary.grandTotal.toFixed(0)} Kč</span>
                </div>

                <div className="mt-3">
                  <div className="text-[11px] text-slate-300 mb-1">
                    Podle činností
                  </div>
                  <div className="space-y-1 max-h-32 overflow-auto pr-1 custom-scrollbar">
                    {Object.keys(daySummary.perActivity).length === 0 && (
                      <div className="text-[11px] text-slate-400">
                        Zatím žádné účtované činnosti.
                      </div>
                    )}
                    {Object.values(daySummary.perActivity).map((p: any) => (
                      <div
                        key={p.name}
                        className="flex justify-between text-[11px] text-slate-200"
                      >
                        <span>
                          {p.name} ({minutesToHoursString(p.minutes)} h)
                        </span>
                        <span>{p.amount.toFixed(0)} Kč</span>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-slate-900 border-slate-800 text-slate-100">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-400" />
                  Přehled dní v měsíci
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 max-h-[320px] overflow-auto pr-1 custom-scrollbar text-xs">
                {monthDays.length === 0 && (
                  <div className="text-slate-300">
                    V tomto měsíci zatím žádné směny.
                  </div>
                )}
                {monthDays.map((d: any) => {
                  const sum = calculateDaySummary(
                    d,
                    data.activityTypes,
                    data.settings,
                    now
                  );
                  const active = d.date === currentDate;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => setCurrentDate(d.date)}
                      className={`w-full flex items-center justify-between px-2 py-1 rounded-md text-left border ${
                        active
                          ? "bg-emerald-500/10 border-emerald-500/60 text-emerald-50"
                          : "bg-slate-950/40 border-slate-800 text-slate-200 hover:bg-slate-900"
                      }`}
                    >
                      <span className="flex items-center gap-1">
                        <span className="w-16 inline-block">
                          {formatDateLabel(d.date)}
                        </span>
                        <span className="text-[11px] text-slate-300">
                          {minutesToHoursString(sum.paidMinutes)} h
                        </span>
                      </span>
                      <span className="text-[11px] font-semibold">
                        {sum.grandTotal.toFixed(0)} Kč
                      </span>
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      {activitySelectionOpen && (
        <ActivitySelectionModal
          mode={activitySelectionMode}
          activityTypes={data.activityTypes}
          onSelectType={(id) => {
            if (activitySelectionMode === "pause") {
              startPauseSegment();
            } else {
              startSegment(id);
            }
          }}
          pauseReason={pauseReason}
          onChangePauseReason={setPauseReason}
          onClose={() => setActivitySelectionOpen(false)}
        />
      )}

      {showSettings && (
        <SettingsDrawer
          activityTypes={data.activityTypes}
          settings={data.settings}
          onClose={() => setShowSettings(false)}
          onAddActivityType={handleAddActivityType}
          onUpdateActivityType={handleUpdateActivityType}
          onDeleteActivityType={handleDeleteActivityType}
          onUpdateSettings={(patch) =>
            updateData((prev: any) => ({
              ...prev,
              settings: { ...prev.settings, ...patch },
            }))
          }
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackupObject}
        />
      )}
    </div>
  );
}

function SummaryPill({
  label,
  value,
  highlighted,
}: {
  label: string;
  value: string;
  highlighted?: boolean;
}) {
  const base =
    "px-3 py-1 rounded-full text-xs flex flex-col bg-slate-900 border border-slate-700";
  const highlight =
    " bg-emerald-500/10 border-emerald-500/60 text-emerald-100 font-semibold";
  return (
    <div className={base + (highlighted ? highlight : " text-slate-100")}>
      <span className="uppercase tracking-wide text-[10px] text-slate-300">
        {label}
      </span>
      <span>{value}</span>
    </div>
  );
}

function CurrentTimer({
  runningSegment,
  activityTypes,
  now,
}: {
  runningSegment: any;
  activityTypes: any[];
  now: Date;
}) {
  if (!runningSegment) {
    return (
      <div className="text-right text-xs text-slate-300">
        <div>Žádný běžící úsek</div>
        <div className="text-[11px]">Připrav se na další směnu 🙂</div>
      </div>
    );
  }

  const at = getActivityType(activityTypes, runningSegment.activityTypeId);
  const name = at ? at.name : "Činnost";
  const minutes = diffMinutes(runningSegment.start, now.toISOString());
  const hours = minutesToHoursString(minutes);

  return (
    <div className="text-right text-xs text-emerald-100">
      <div className="font-semibold text-sm">{name}</div>
      <div>{hours} h běží</div>
      <div className="text-[11px] text-slate-300">
        Od {formatTimeFromISO(runningSegment.start)}
      </div>
    </div>
  );
}

function SegmentRow({
  segment,
  activityTypes,
  now,
  onChangeTime,
  onChangeRate,
  onChangeNote,
  onDelete,
}: {
  segment: any;
  activityTypes: any[];
  now: Date;
  onChangeTime: (id: string, field: "start" | "end", time: string) => void;
  onChangeRate: (id: string, rate: string) => void;
  onChangeNote: (id: string, note: string) => void;
  onDelete: (id: string) => void;
}) {
  const at = getActivityType(activityTypes, segment.activityTypeId);
  const name = at ? at.name : "Činnost";

  function isoToTime(iso: string | null) {
    if (!iso) return "";
    const d = new Date(iso);
    const h = String(d.getHours()).padStart(2, "0");
    const m = String(d.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
  }

  const endISO = segment.end || now.toISOString();
  const minutes = diffMinutes(segment.start, endISO);
  const hours = minutesToHoursString(minutes);

  return (
    <div className="border border-slate-800 rounded-md px-2 py-1.5 bg-slate-950/60 flex flex-col gap-1">
      <div className="flex items-center gap-2 text-xs">
        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-100 text-[11px]">
          {name}
        </span>
        <div className="flex items-center gap-1 text-[11px] text-slate-300">
          <Input
            type="time"
            value={isoToTime(segment.start)}
            onChange={(e) => onChangeTime(segment.id, "start", e.target.value)}
            className="h-7 w-[80px] bg-slate-950/70 border-slate-700 text-[11px] text-slate-100 px-1"
          />
          <span>–</span>
          <Input
            type="time"
            value={segment.end ? isoToTime(segment.end) : ""}
            onChange={(e) => onChangeTime(segment.id, "end", e.target.value)}
            className="h-7 w-[80px] bg-slate-950/70 border-slate-700 text-[11px] text-slate-100 px-1"
          />
          <span className="ml-1 text-slate-200 font-semibold">{hours} h</span>
        </div>
        <div className="flex items-center gap-1 ml-auto text-[11px]">
          <Input
            type="number"
            min={0}
            value={segment.hourlyRate}
            onChange={(e) => onChangeRate(segment.id, e.target.value)}
            className="h-7 w-[70px] bg-slate-950/70 border-slate-700 text-[11px] text-slate-100 px-1"
          />
          <span className="text-slate-300">Kč/h</span>
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7 text-slate-400 hover:text-rose-400 ml-1"
          onClick={() => onDelete(segment.id)}
        >
          <Trash2 className="w-3 h-3" />
        </Button>
      </div>
      <div className="flex items-center gap-2 text-[11px] text-slate-300">
        <Input
          placeholder="Poznámka / číslo zakázky..."
          value={segment.note || ""}
          onChange={(e) => onChangeNote(segment.id, e.target.value)}
          className="h-7 bg-slate-950/70 border-slate-800 text-[11px] text-slate-100 px-2"
        />
      </div>
    </div>
  );
}

function ActivitySelectionModal({
  mode,
  activityTypes,
  onSelectType,
  pauseReason,
  onChangePauseReason,
  onClose,
}: {
  mode: "start" | "change" | "pause";
  activityTypes: any[];
  onSelectType: (id: string) => void;
  pauseReason: string;
  onChangePauseReason: (val: string) => void;
  onClose: () => void;
}) {
  const title =
    mode === "pause" ? "Spustit pauzu" : mode === "start" ? "Začít činnost" : "Změnit činnost";

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-40">
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-xl w-full max-w-sm mx-2 p-4 space-y-3">
        <div className="flex items-center justify-between mb-1">
          <div className="text-sm font-semibold text-slate-100">{title}</div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-400 hover:text-slate-200"
          >
            Zavřít
          </button>
        </div>

        {mode !== "pause" && (
          <div className="space-y-2">
            <div className="text-[11px] text-slate-300">Vyber činnost:</div>
            <div className="flex flex-wrap gap-2">
              {activityTypes.map((t: any) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectType(t.id)}
                  className="px-2 py-1 rounded-full text-xs bg-slate-800 hover:bg-emerald-600 hover:text-slate-950 text-slate-100"
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === "pause" && (
          <div className="space-y-2 mt-1">
            <div className="text-[11px] text-slate-300">
              Důvod pauzy (nepovinné, např. oběd, osobní, lékař):
            </div>
            <Input
              value={pauseReason}
              onChange={(e) => onChangePauseReason(e.target.value)}
              placeholder="Např. Oběd"
              className="bg-slate-950/70 border-slate-700 text-slate-100 text-xs"
            />
            <div className="flex justify-end gap-2 pt-1">
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-slate-300"
                onClick={onClose}
              >
                Zrušit
              </Button>
              <Button
                size="sm"
                className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs"
                onClick={() => {
                  onSelectType("pauza");
                  onClose();
                }}
              >
                Spustit pauzu
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SettingsDrawer({
  activityTypes,
  settings,
  onClose,
  onAddActivityType,
  onUpdateActivityType,
  onDeleteActivityType,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
}: {
  activityTypes: any[];
  settings: any;
  onClose: () => void;
  onAddActivityType: () => void;
  onUpdateActivityType: (id: string, patch: any) => void;
  onDeleteActivityType: (id: string) => void;
  onUpdateSettings: (patch: any) => void;
  onExportBackup: () => void;
  onImportBackup: (obj: any) => void;
}) {
  return (
    <div className="fixed inset-0 bg-black/60 flex justify-end z-50">
      <div className="w-full max-w-md h-full bg-slate-950 border-l border-slate-800 flex flex-col">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold text-slate-100">
              Nastavení aplikace
            </div>
            <div className="text-[11px] text-slate-300">
              Přednastavené činnosti, sazby, kilometry a záloha dat.
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="text-xs text-slate-300"
            onClick={onClose}
          >
            Zavřít
          </Button>
        </div>

        <div className="flex-1 overflow-auto px-4 py-3 space-y-4 text-xs">
          <section className="space-y-2">
            <div className="font-semibold text-slate-200 text-sm">
              Přednastavené činnosti
            </div>
            <p className="text-[11px] text-slate-300">
              Tady si nadefinuj typy práce (Dílna, Montáž, Cesta...). Každá může
              mít vlastní hodinovou sazbu.
            </p>
            <div className="space-y-2">
              {activityTypes.map((t: any) => (
                <div
                  key={t.id}
                  className="flex items-center gap-2 border border-slate-800 rounded-md px-2 py-1 bg-slate-900/70"
                >
                  <Input
                    value={t.name}
                    onChange={(e) =>
                      onUpdateActivityType(t.id, { name: e.target.value })
                    }
                    className="bg-transparent border-none h-7 px-1 text-slate-100 text-xs flex-1"
                  />
                  <Input
                    type="number"
                    min={0}
                    value={t.defaultHourlyRate}
                    onChange={(e) =>
                      onUpdateActivityType(t.id, {
                        defaultHourlyRate: Math.max(
                          0,
                          Number(e.target.value) || 0
                        ),
                      })
                    }
                    className="bg-slate-950/60 border-slate-700 h-7 w-20 text-xs text-slate-100"
                  />
                  <span className="text-[10px] text-slate-300">Kč/h</span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-slate-400 hover:text-rose-400"
                    onClick={() => onDeleteActivityType(t.id)}
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              size="sm"
              className="mt-1 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs"
              onClick={onAddActivityType}
            >
              Přidat činnost
            </Button>
          </section>

          <section className="space-y-2">
            <div className="font-semibold text-slate-200 text-sm">
              Kilometry a zaokrouhlení
            </div>
            <div className="flex items-center gap-2">
              <div className="flex flex-col flex-1 gap-1">
                <Label className="text-[11px] text-slate-300">
                  Zaokrouhlení času (min)
                </Label>
                <select
                  value={String(settings.roundingMinutes)}
                  onChange={(e) =>
                    onUpdateSettings({
                      roundingMinutes: Number(e.target.value) || 1,
                    })
                  }
                  className="h-8 bg-slate-900/80 border-slate-700 text-slate-100 text-xs rounded-md px-2"
                >
                  <option value="1">1 minuta</option>
                  <option value="5">5 minut</option>
                  <option value="15">15 minut</option>
                  <option value="30">30 minut</option>
                </select>
              </div>
            </div>
            <p className="text-[11px] text-slate-200">
              Zaokrouhlení se používá při výpočtu hodin pro přehledy (účtované
              hodiny).
            </p>
          </section>

          <section className="space-y-2">
            <div className="font-semibold text-slate-200 text-sm">
              Záloha dat
            </div>
            <p className="text-[11px] text-slate-200">
              Zálohu můžeš stáhnout jako JSON soubor a později ji zase nahrát
              (např. při změně telefonu).
            </p>
            <div className="flex flex-col gap-2">
              <Button
                size="sm"
                className="bg-slate-800 hover:bg-slate-700 text-slate-100"
                onClick={onExportBackup}
              >
                Stáhnout zálohu
              </Button>
              <div className="flex flex-col gap-1 text-[11px] text-slate-200">
                <span>Načíst zálohu:</span>
                <input
                  type="file"
                  accept="application/json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = (event) => {
                      try {
                        const text = event.target?.result;
                        if (typeof text !== "string") return;
                        const parsed = JSON.parse(text);
                        onImportBackup(parsed);
                      } catch (err) {
                        console.error("Failed to import backup", err);
                      }
                    };
                    reader.readAsText(file);
                    e.target.value = "";
                  }}
                  className="text-[11px] text-slate-200 file:text-[11px] file:bg-slate-800 file:text-slate-100 file:border-0 file:px-2 file:py-1"
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
