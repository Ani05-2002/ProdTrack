import { useEffect, useState } from "react";
import {
  Alert, Box, Button, Chip, CircularProgress, MenuItem,
  Paper, Table, TableBody, TableCell, TableContainer,
  TableHead, TablePagination, TableRow, TextField, Typography,
} from "@mui/material";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import apiRequest from "../../lib/api.js";
import CorePageShell from "../../components/CorePageShell.jsx";
import HRAttendance from "./Attendance.jsx";

const STATUSES = [
  ["present", "Present", "#16a34a"],
  ["absent", "Absent", "#dc2626"],
  ["leave", "On leave", "#d97706"],
  ["halfDay", "Half day", "#7c3aed"],
  ["notMarked", "Not marked", "#94a3b8"],
  ["other", "Other", "#64748b"],
];
const count = (value) => Number(value) || 0;
// Keep attendance totals accurate without displaying a separate Training category.
const displayAttendance = (summary = {}) => ({
  ...summary,
  other: count(summary.other) + count(summary.training),
});
const formatDate = (value) => value
  ? new Date(`${value}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }) : "—";
const panelStyle = {
  p: 2, minWidth: 0, borderRadius: 2, border: "1px solid #fff",
  bgcolor: "rgba(255,255,255,.58)", boxShadow: "0 4px 14px rgba(16,35,61,.06)",
};
const buttonStyle = { textTransform: "none", borderRadius: 2, fontWeight: 700 };
const blueButton = { ...buttonStyle, bgcolor: "#2f66e8", "&:hover": { bgcolor: "#2455cd" } };
const twoColumns = { display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0,1fr) minmax(0,1fr)" }, gap: 2 };

function Panel({ title, action, children }) {
  return (
    <Paper elevation={0} sx={panelStyle}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1, mb: 2 }}>
        <Typography sx={{ fontSize: 16, fontWeight: 800, color: "#10243e" }}>{title}</Typography>
        {action}
      </Box>
      {children}
    </Paper>
  );
}

function Metric({ label, value, color, note }) {
  return (
    <Paper elevation={0} sx={{ ...panelStyle, borderLeft: `4px solid ${color}` }}>
      <Typography sx={{ fontSize: 13, color: "#64748b" }}>{label}</Typography>
      <Typography sx={{ fontSize: 29, fontWeight: 800, color, my: .5 }}>{value}</Typography>
      <Typography sx={{ fontSize: 11.5, color: "#64748b" }}>{note}</Typography>
    </Paper>
  );
}

function AttendanceChart({ summary }) {
  const total = STATUSES.reduce((sum, [key]) => sum + count(summary[key]), 0);
  let offset = 0;
  const stops = STATUSES.filter(([key]) => count(summary[key]) > 0).map(([key, , color]) => {
    const start = offset;
    offset += count(summary[key]) / total * 100;
    return `${color} ${start}% ${offset}%`;
  });
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 3 }}>
      <Box role="img" aria-label={`${total} attendance-eligible employees`} sx={{ width: 164, height: 164, borderRadius: "50%", flexShrink: 0, display: "grid", placeItems: "center", background: total ? `conic-gradient(${stops.join(",")})` : "#e2e8f0" }}>
        <Box sx={{ width: 122, height: 122, borderRadius: "50%", bgcolor: "#f8faff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <Typography sx={{ fontSize: 28, fontWeight: 800 }}>{total}</Typography>
          <Typography sx={{ fontSize: 11, color: "#64748b" }}>Eligible employees</Typography>
        </Box>
      </Box>
      <Box sx={{ flex: "1 1 150px", maxWidth: 280 }}>
        {STATUSES.map(([key, label, color]) => (
          <Box key={key} sx={{ display: "flex", alignItems: "center", gap: 1, py: .45 }}>
            <Box sx={{ width: 10, height: 10, borderRadius: 1, bgcolor: color }} />
            <Typography sx={{ fontSize: 13, flex: 1 }}>{label}</Typography>
            <Typography sx={{ fontSize: 13, fontWeight: 700 }}>{count(summary[key])}</Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

function WeeklyChart({ days }) {
  const recorded = STATUSES.filter(([key]) => key !== "notMarked");
  const dayTotal = (day) => recorded.reduce((sum, [key]) => sum + count(day[key]), 0);
  const maximum = Math.max(1, ...days.map(dayTotal));
  return (
    <>
      <Box sx={{ display: "flex", justifyContent: "space-around", gap: .8, alignItems: "flex-end", height: 180 }}>
        {days.map((day) => (
          <Box key={day.date} sx={{ flex: 1, minWidth: 0, textAlign: "center" }}>
            <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{dayTotal(day)}</Typography>
            <Box sx={{ height: 135, display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", mb: .5 }}>
              <Box title={`${formatDate(day.date)}: ${recorded.map(([key, label]) => `${label}: ${count(day[key])}`).join(", ")}`} sx={{ display: "flex", flexDirection: "column-reverse", width: "65%", maxWidth: 44, height: `${dayTotal(day) / maximum * 100}%`, overflow: "hidden", borderRadius: "5px 5px 0 0" }}>
                {recorded.map(([key, , color]) => <Box key={key} sx={{ flex: count(day[key]), bgcolor: color }} />)}
              </Box>
            </Box>
            <Typography sx={{ fontSize: 10.5, color: "#64748b" }}>{day.date.slice(8)}/{day.date.slice(5, 7)}</Typography>
          </Box>
        ))}
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.2, mt: 1 }}>
        {recorded.map(([key, label, color]) => <Box key={key} sx={{ display: "flex", alignItems: "center", gap: .5 }}><Box sx={{ width: 9, height: 9, bgcolor: color, borderRadius: .5 }} /><Typography sx={{ fontSize: 11 }}>{label}</Typography></Box>)}
      </Box>
      <Typography sx={{ fontSize: 11, color: "#64748b", mt: 1 }}>Recorded attendance for currently active employees. Unmarked records are excluded.</Typography>
    </>
  );
}

// Attendance page for Admin and all Managers.
export function ManagementAttendance(props) {
  return (
    <HRDashboard
      {...props}
      attendanceOnly
    />
  );
}
export default function HRDashboard({
  onNavigate,
  attendanceOnly = false,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [shift, setShift] = useState("all");
  const [page, setPage] = useState(0);
  const rowsPerPage = 5;

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const result = await apiRequest("/hr/dashboard", { cache: "no-store" });
        if (!result.success) throw new Error(result.message || "Unable to load dashboard.");
        if (active) { setData(result); setPage(0); }
      } catch (err) {
        if (active) setError(err.message || "Unable to load dashboard.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [refresh]);

  const s = data?.summary || {};
  const recruitment = data?.recruitment || {};
  const employees = (data?.attendanceDetails || []).map((employee) =>
    employee.attendance_category === "training"
      ? { ...employee, attendance_category: "other", attendance_status: "Other" }
      : employee
  );
  const shifts = [...new Set(employees.map((e) => e.shift_name).filter(Boolean))];
  const filtered = employees.filter((e) =>
    `${e.employee_name || ""} ${e.employee_id || ""}`.toLowerCase().includes(search.trim().toLowerCase()) &&
    (status === "all" || e.attendance_category === status) &&
    (shift === "all" || e.shift_name === shift)
  );
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / rowsPerPage) - 1));
  const metrics = [
    ["Total employees", count(s.totalEmployees), "#2563eb", "Active employees"],
    ["Present today", count(s.presentToday), "#16a34a", "Recorded present"],
    ["Absent today", count(s.absentToday), "#dc2626", "Recorded absent"],
    ["On leave today", count(s.onLeaveToday), "#d97706", "Full-day leave"],
    ["Half days", count(s.halfDayToday), "#7c3aed", "Recorded half days"],
    ["Not marked", count(s.notMarkedToday), "#64748b", "Attendance not recorded"],
    ["Pending leave requests", count(s.pendingLeaveRequests), "#ea580c", "Awaiting review"],
    ["Late work starts", count(s.lateStarts), "#be185d", "Indexers & Team Leaders · no grace period"],
    ["Average working hours", employees.some(e => e.working_hours != null) ? `${count(s.averageWorkingHours).toFixed(2)} h` : "—", "#0891b2", "Employees with recorded work time"],
  ];
  const go = (path) => onNavigate?.(path);

  return (
    <CorePageShell
      breadcrumb={attendanceOnly ? "Attendance" : "HR"}
      title={attendanceOnly ? "Attendance" : "HR Dashboard"}
      description={
        attendanceOnly
          ? "Monitor employee attendance, working hours and leave requests."
          : "Monitor workforce, attendance, leave requests and recruitment."
      }
      headerExtra={<>
        {data && <Typography sx={{ fontSize: 13, color: "#64748b" }}>{formatDate(data.date)} · IST</Typography>}
        <Button variant="contained" startIcon={<RefreshRoundedIcon />} sx={blueButton} disabled={loading} onClick={() => setRefresh(v => v + 1)}>Refresh</Button>
      </>}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}{data ? " Showing last successfully loaded data." : ""}</Alert>}
      {loading && !data && <Box sx={{ display: "grid", placeItems: "center", py: 8 }}><CircularProgress /></Box>}
      {data && <Box sx={{ display: "grid", gap: 2 }}>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(3,minmax(0,1fr))" }, gap: 2 }}>
          {metrics.map(([label, value, color, note]) => <Metric key={label} {...{ label, value, color, note }} />)}
        </Box>
        <Box sx={twoColumns}>
          <Panel title="Today's attendance"><AttendanceChart summary={displayAttendance(data.attendanceSummary)} /></Panel>
          <Panel title="Last 7 days attendance"><WeeklyChart days={(data.weeklyAttendance || []).map(displayAttendance)} /></Panel>
        </Box>
        {!attendanceOnly && <>

          <Panel title="Pending leave requests" action={<Button sx={buttonStyle} onClick={() => go("attendance")}>View all</Button>}>
            <TableContainer><Table size="small"><TableHead><TableRow>{["Employee", "Leave type", "From", "To", "Status"].map(h => <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>)}</TableRow></TableHead><TableBody>
              {(data.pendingLeaveRequests || []).map(r => <TableRow key={r.id} hover><TableCell>{r.employee_name}<Typography sx={{ fontSize: 11, color: "#64748b" }}>{r.employee_id}</Typography></TableCell><TableCell>{r.leave_type || "—"}</TableCell><TableCell>{formatDate(r.start_date)}</TableCell><TableCell>{formatDate(r.end_date)}</TableCell><TableCell><Chip size="small" color="warning" label="Pending" /></TableCell></TableRow>)}
              {!data.pendingLeaveRequests?.length && <TableRow><TableCell colSpan={5} align="center">No pending leave requests.</TableCell></TableRow>}
            </TableBody></Table></TableContainer>
          </Panel>
          <Box sx={twoColumns}>
            <Panel title="Workforce overview">
              {(data.workforce || []).map(r => <Box key={r.role} sx={{ mb: 1.4 }}><Box sx={{ display: "flex", justifyContent: "space-between", fontSize: 13, mb: .5 }}><span>{r.role}</span><strong>{count(r.count)}</strong></Box><Box sx={{ height: 7, bgcolor: "#e0e7f0", borderRadius: 2 }}><Box sx={{ height: 7, width: `${Math.min(100, count(r.count) / Math.max(1, count(s.totalEmployees)) * 100)}%`, bgcolor: "#3478ed", borderRadius: 2 }} /></Box></Box>)}
            </Panel>
            <Panel title="Recruitment overview" action={<Button sx={buttonStyle} onClick={() => go("recruitment")}>View all</Button>}>
              {[["Active forms", recruitment.activeForms], ["Total applications", recruitment.totalApplications], ["New applications", recruitment.newApplications], ["Reviewed applications", recruitment.reviewedApplications], ["Shortlisted", recruitment.shortlisted], ["Selected", recruitment.selected]].map(([label, value]) => <Box key={label} sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", py: 1, borderBottom: "1px solid #e0e7f0" }}><Typography sx={{ fontSize: 13 }}>{label}</Typography><Typography sx={{ fontWeight: 800, color: "#2563eb" }}>{count(value)}</Typography></Box>)}
            </Panel>
          </Box>
        </>}

        <Panel
          title="Today's attendance monitoring"
          action={
            !attendanceOnly && (
              <Button
                sx={buttonStyle}
                onClick={() => go("our-team")}
              >
                Our Team
              </Button>
            )
          }
        >
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, mb: 2 }}>
            <TextField size="small" label="Search employee" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} />
            <TextField select size="small" label="Status" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }} sx={{ minWidth: 140 }}><MenuItem value="all">All statuses</MenuItem>{STATUSES.map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}</TextField>
            <TextField select size="small" label="Shift" value={shift} onChange={e => { setShift(e.target.value); setPage(0); }} sx={{ minWidth: 140 }}><MenuItem value="all">All shifts</MenuItem>{shifts.map(name => <MenuItem key={name} value={name}>{name}</MenuItem>)}</TextField>
          </Box>
          <TableContainer><Table size="small"><TableHead><TableRow>{["Employee", "Role", "Shift", "Work start (IST)", "Working hours", "Attendance"].map(h => <TableCell key={h} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{h}</TableCell>)}</TableRow></TableHead><TableBody>
            {filtered.slice(currentPage * rowsPerPage, (currentPage + 1) * rowsPerPage).map(e => { const color = STATUSES.find(([key]) => key === e.attendance_category)?.[2] || "#64748b"; return <TableRow key={e.user_id} hover><TableCell>{e.employee_name}<Typography sx={{ fontSize: 11, color: "#64748b" }}>{e.employee_id}</Typography></TableCell><TableCell>{e.role_name}</TableCell><TableCell>{e.shift_name || "—"}</TableCell><TableCell>{e.work_start_time || "—"}{e.is_late && <Typography sx={{ fontSize: 11, color: "#dc2626" }}>Late work start</Typography>}</TableCell><TableCell>{e.working_hours == null ? "—" : `${count(e.working_hours).toFixed(2)} h`}</TableCell><TableCell><Chip size="small" label={e.attendance_status} sx={{ color, bgcolor: `${color}15`, fontWeight: 700 }} /></TableCell></TableRow>; })}
            {!filtered.length && <TableRow><TableCell colSpan={6} align="center">No matching employees.</TableCell></TableRow>}
          </TableBody></Table></TableContainer>
          <TablePagination component="div" count={filtered.length} page={currentPage} rowsPerPage={rowsPerPage} rowsPerPageOptions={[rowsPerPage]} onPageChange={(_, next) => setPage(next)} />
        </Panel>
      </Box>}

      {attendanceOnly && (
        <Box sx={{ mt: 2 }}>
          <HRAttendance
            onDecision={() => setRefresh(v => v + 1)}
          />
        </Box>
      )}

    </CorePageShell>
  );
}