"use client";

import { useEffect, useState } from "react";
import dayjs from "dayjs";
import "dayjs/locale/vi";
import { DateTimePicker } from "@mui/x-date-pickers/DateTimePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";

type Props = {
  startTime: string;
  endTime: string;
  onStartChange: (value: string) => void;
  onEndChange: (value: string) => void;
};

export default function BookingTimeInputs({ startTime, endTime, onStartChange, onEndChange }: Props) {
  const [exitDraft, setExitDraft] = useState<dayjs.Dayjs | null>(null);
  const start = startTime ? new Date(startTime) : null;
  const end = endTime ? new Date(endTime) : null;
  const difference = start && end ? (end.getTime() - start.getTime()) / 3600_000 : 0;
  const hours = Number.isInteger(difference) && difference >= 1 ? difference : null;

  useEffect(() => {
    setExitDraft(endTime ? dayjs(endTime) : null);
  }, [endTime]);

  function changeStart(value: Date | null) {
    if (!value || Number.isNaN(value.getTime())) {
      onStartChange("");
      onEndChange("");
      return;
    }
    value.setSeconds(0, 0);
    onStartChange(value.toISOString());
    onEndChange(hours === null ? "" : new Date(value.getTime() + hours * 3600_000).toISOString());
  }

  function changeEnd(value: Date | null) {
    if (!start || !value || Number.isNaN(value.getTime())) {
      onEndChange("");
      return;
    }
    // The minute column is visible, but only the entry minute is selectable.
    value.setMinutes(start.getMinutes(), 0, 0);
    onEndChange(value.getTime() >= start.getTime() + 3600_000 ? value.toISOString() : "");
  }

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="vi">
      <div className="grid grid-cols-1 gap-2.5">
        <DateTimePicker
          label="Giờ vào"
          value={startTime ? dayjs(startTime) : null}
          onChange={(value) => changeStart(value?.isValid() ? value.toDate() : null)}
          format="DD/MM/YYYY HH:mm"
          ampm={false}
          minutesStep={1}
          timeSteps={{ minutes: 1 }}
          disablePast
          minDateTime={dayjs()}
          maxDateTime={dayjs().add(30, "day")}
          slotProps={{
            popper: { sx: { zIndex: 200 } },
            dialog: { sx: { zIndex: 200 } },
            textField: { size: "small", fullWidth: true, error: false },
          }}
        />
        <DateTimePicker
          label="Giờ ra"
          value={exitDraft}
          onOpen={() => setExitDraft(endTime ? dayjs(endTime) : dayjs(startTime).add(1, "hour"))}
          onChange={(value) => setExitDraft(value)}
          onAccept={(value) => changeEnd(value?.isValid() ? value.toDate() : null)}
          onClose={() => setExitDraft(endTime ? dayjs(endTime) : null)}
          format="DD/MM/YYYY HH:mm"
          ampm={false}
          views={["year", "month", "day", "hours", "minutes"]}
          minutesStep={1}
          timeSteps={{ minutes: 1 }}
          shouldDisableTime={(value, view) => view === "minutes" && value.minute() !== start?.getMinutes()}
          disabled={!startTime}
          minDateTime={startTime ? dayjs(startTime).add(1, "hour") : undefined}
          slotProps={{
            popper: { sx: { zIndex: 200 } },
            dialog: { sx: { zIndex: 200 } },
            textField: { size: "small", fullWidth: true, error: false, slotProps: { input: { readOnly: true } } },
          }}
        />
        <p className="text-[11px] text-slate-500">
          Chọn ngày và giờ ra. Phút được khóa theo giờ vào
          {start ? ` (${String(start.getMinutes()).padStart(2, "0")})` : ""}.
          {hours !== null ? ` Thời lượng: ${hours} giờ.` : ""}
        </p>
      </div>
    </LocalizationProvider>
  );
}
