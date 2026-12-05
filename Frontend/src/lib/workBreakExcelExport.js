
import ExcelJS from "exceljs";
import apiRequest from "./api.js";

// ======================================================
// FORMAT TIMESTAMPS IN IST
// ======================================================

const formatIST = (value) => {

    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
    }).format(date);
};

// Store durations as numeric Excel time values.
// Allows users to calculate totals in Excel.

const excelDuration = (seconds) =>
    Math.max(0, Number(seconds) || 0) / 86400;

// Prevent user-entered text from being treated
// as spreadsheet formulas.

const safeText = (value) => {

    const text = String(value ?? "");

    return /^\s*[=+\-@]/.test(text)
        ? `'${text}`
        : text;
};

// ======================================================
// STATUS CONFIGURATION
// ======================================================

const STATUS = {

    WORKING: {
        label: "Working",
        color: "FF75D5A1",
    },

    ON_BREAK: {
        label: "On Break",
        color: "FFFFD966",
    },

    BREAK_EXCEEDED: {
        label: "Break Exceeded",
        color: "FFFF6666",
    },

    STOPPED: {
        label: "Stopped",
        color: "FFD9E2F3",
    },

    NOT_STARTED: {
        label: "Not Started",
        color: "FFF1F5F9",
    },

    COMPLETED: {
        label: "Completed",
        color: "FF75D5A1",
    },

    COMPLETED_EXCEEDED: {
        label: "Completed - Exceeded",
        color: "FFFF6666",
    },
};

const statusLabel = (status) =>
    STATUS[status]?.label || status || "";

// ======================================================
// WORKSHEET FORMATTING
// ======================================================

function styleWorksheet(
    sheet,
    durationColumns,
    statusColumn,
    exceededColumn
) {

    sheet.views = [
        {
            state: "frozen",
            ySplit: 1,
        },
    ];

    sheet.autoFilter = {
        from: {
            row: 1,
            column: 1,
        },
        to: {
            row: sheet.rowCount,
            column: sheet.columnCount,
        },
    };

    durationColumns.forEach((column) => {

        sheet.getColumn(column).numFmt =
            "[h]:mm:ss";
    });

    sheet.eachRow(
        { includeEmpty: true },
        (row, rowNumber) => {

            row.height = rowNumber === 1
                ? 32
                : 26;

            for (
                let column = 1;
                column <= sheet.columnCount;
                column++
            ) {

                const cell = row.getCell(column);

                cell.border = {

                    top: {
                        style: "thin",
                        color: { argb: "FF000000" },
                    },

                    bottom: {
                        style: "thin",
                        color: { argb: "FF000000" },
                    },

                    left: {
                        style: "thin",
                        color: { argb: "FF000000" },
                    },

                    right: {
                        style: "thin",
                        color: { argb: "FF000000" },
                    },
                };

                cell.alignment = {
                    vertical: "middle",
                    horizontal: "center",
                    wrapText: true,
                };

                if (rowNumber === 1) {

                    cell.fill = {
                        type: "pattern",
                        pattern: "solid",
                        fgColor: {
                            argb: "FF3478ED",
                        },
                    };

                    cell.font = {
                        bold: true,
                        color: {
                            argb: "FFFFFFFF",
                        },
                    };

                } else {

                    cell.font = {
                        size: 11,
                        color: {
                            argb: "FF000000",
                        },
                    };
                }
            }

            if (rowNumber === 1) return;

            // Apply status background color.

            const statusCell =
                row.getCell(statusColumn);

            const config = Object.values(STATUS)
                .find(
                    (item) =>
                        item.label === statusCell.value
                );

            if (config) {

                statusCell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: {
                        argb: config.color,
                    },
                };

                statusCell.font = {
                    bold: true,
                    color: {
                        argb: "FF000000",
                    },
                };
            }

            // Highlight exceeded break time.

            const exceededCell =
                row.getCell(exceededColumn);

            if (Number(exceededCell.value) > 0) {

                exceededCell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: {
                        argb: "FFFFCCCC",
                    },
                };

                exceededCell.font = {
                    bold: true,
                    color: {
                        argb: "FFDC2626",
                    },
                };
            }
        }
    );
}

// ======================================================
// DOWNLOAD WORK AND BREAK REPORT
// ======================================================

export async function downloadWorkBreakReport({
    employees,
    reportDate,
    onProgress,
}) {

    if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
        throw new Error("Select a valid report date.");
    }

    if (!Array.isArray(employees) || !employees.length) {
        throw new Error("No employees available to export.");
    }

    // ==================================================
    // FETCH INDIVIDUAL EMPLOYEE HISTORY
    // ==================================================

    const records = [];

    let completed = 0;

    onProgress?.({
        completed,
        total: employees.length,
    });

    // Fetch only four employees simultaneously
    // to avoid unnecessary backend load.

    for (
        let index = 0;
        index < employees.length;
        index += 4
    ) {

        const batch = employees.slice(
            index,
            index + 4
        );

        const results = await Promise.all(

            batch.map(async (employee) => {

                const history = await apiRequest(
                    `/work-time/reports/employee/${encodeURIComponent(
                        employee.userId
                    )}?date=${encodeURIComponent(reportDate)}`
                );

                if (
                    !history.success ||
                    !history.summary ||
                    !Array.isArray(history.workSessions) ||
                    !Array.isArray(history.breakHistory) ||
                    String(history.employee?.userId) !==
                        String(employee.userId) ||
                    history.reportDate !== reportDate
                ) {

                    throw new Error(
                        `Unable to download history for ${employee.employeeName}.`
                    );
                }

                completed++;

                onProgress?.({
                    completed,
                    total: employees.length,
                });

                return {
                    employee,
                    history,
                };
            })
        );

        records.push(...results);
    }

    // ==================================================
    // CREATE EXCEL WORKBOOK
    // ==================================================

    const workbook = new ExcelJS.Workbook();

    workbook.creator = "ProdTrack";

    workbook.title =
        `Work and Break Report - ${reportDate}`;

    workbook.created = new Date();

    // ==================================================
    // SHEET 1: EMPLOYEE SUMMARY
    // ==================================================

    const summarySheet = workbook.addWorksheet(
        "Employee Summary"
    );

    summarySheet.columns = [

        { header: "Work Date", width: 16 },
        { header: "Employee ID", width: 18 },
        { header: "Employee Name", width: 28 },
        { header: "Team Leader", width: 28 },
        { header: "First Start (IST)", width: 28 },
        { header: "Last Stop (IST)", width: 28 },
        { header: "Work Sessions", width: 18 },
        { header: "Breaks Taken", width: 16 },
        { header: "Gross Work Time", width: 20 },
        { header: "Total Break Time", width: 20 },
        { header: "Net Work Time", width: 20 },
        { header: "Exceeded Time", width: 20 },
        { header: "Status", width: 24 },
    ];

    // ==================================================
    // SHEET 2: WORK SESSIONS
    // ==================================================

    const sessionsSheet = workbook.addWorksheet(
        "Work Sessions"
    );

    sessionsSheet.columns = [

        { header: "Work Date", width: 16 },
        { header: "Employee ID", width: 18 },
        { header: "Employee Name", width: 28 },
        { header: "Work Session ID", width: 20 },
        { header: "Started At (IST)", width: 28 },
        { header: "Stopped At (IST)", width: 28 },
        { header: "Breaks Taken", width: 16 },
        { header: "Gross Work Time", width: 20 },
        { header: "Total Break Time", width: 20 },
        { header: "Net Work Time", width: 20 },
        { header: "Exceeded Time", width: 20 },
        { header: "Status", width: 24 },
    ];

    // ==================================================
    // SHEET 3: BREAK HISTORY
    // ==================================================

    const breaksSheet = workbook.addWorksheet(
        "Break History"
    );

    breaksSheet.columns = [

        { header: "Work Date", width: 16 },
        { header: "Employee ID", width: 18 },
        { header: "Employee Name", width: 28 },
        { header: "Work Session ID", width: 20 },
        { header: "Break Session ID", width: 20 },
        { header: "Break Name", width: 28 },
        { header: "Allowed Minutes", width: 18 },
        { header: "Started At (IST)", width: 28 },
        { header: "Expected End (IST)", width: 28 },
        { header: "Ended At (IST)", width: 28 },
        { header: "Actual Duration", width: 20 },
        { header: "Exceeded Time", width: 20 },
        { header: "Status", width: 28 },
    ];

    // ==================================================
    // INSERT EMPLOYEE RECORDS
    // ==================================================

    for (const { employee, history } of records) {

        const summary = history.summary;

        const sessions = history.workSessions;

        const breaks = history.breakHistory;

        const firstSession = sessions[0];

        const lastCompletedSession = [...sessions]
            .reverse()
            .find((item) => item.endedAtUtc);

        const activeSession = sessions.find(
            (item) => !item.endedAtUtc
        );

        const employeeStatus =
            activeSession?.status ||
            (sessions.length
                ? "STOPPED"
                : "NOT_STARTED");

        // Employee summary.

        summarySheet.addRow([

            reportDate,

            safeText(employee.employeeCode),

            safeText(employee.employeeName),

            safeText(employee.teamLeadName),

            formatIST(
                firstSession?.startedAtUtc
            ),

            formatIST(
                lastCompletedSession?.endedAtUtc
            ),

            Number(summary.totalSessions || 0),

            Number(summary.totalBreaks || 0),

            excelDuration(
                summary.grossWorkSeconds
            ),

            excelDuration(
                summary.totalBreakSeconds
            ),

            excelDuration(
                summary.netWorkSeconds
            ),

            excelDuration(
                summary.exceededSeconds
            ),

            statusLabel(employeeStatus),
        ]);

        // Individual work sessions.

        sessions.forEach((session) => {

            sessionsSheet.addRow([

                reportDate,

                safeText(employee.employeeCode),

                safeText(employee.employeeName),

                String(session.workSessionId),

                formatIST(session.startedAtUtc),

                session.endedAtUtc
                    ? formatIST(session.endedAtUtc)
                    : "Not stopped",

                Number(session.totalBreaks || 0),

                excelDuration(
                    session.grossWorkSeconds
                ),

                excelDuration(
                    session.totalBreakSeconds
                ),

                excelDuration(
                    session.netWorkSeconds
                ),

                excelDuration(
                    session.exceededSeconds
                ),

                statusLabel(session.status),
            ]);
        });

        // Individual break records.

        breaks.forEach((item) => {

            breaksSheet.addRow([

                reportDate,

                safeText(employee.employeeCode),

                safeText(employee.employeeName),

                String(item.workSessionId),

                String(item.breakSessionId),

                safeText(item.breakName),

                Number(item.allowedMinutes),

                formatIST(item.startedAtUtc),

                formatIST(item.expectedEndAtUtc),

                item.endedAtUtc
                    ? formatIST(item.endedAtUtc)
                    : "In progress",

                excelDuration(
                    item.actualBreakSeconds
                ),

                excelDuration(
                    item.exceededSeconds
                ),

                statusLabel(item.status),
            ]);
        });
    }

    // ==================================================
    // APPLY EXCEL FORMATTING
    // ==================================================

    styleWorksheet(
        summarySheet,
        [9, 10, 11, 12],
        13,
        12
    );

    styleWorksheet(
        sessionsSheet,
        [8, 9, 10, 11],
        12,
        11
    );

    styleWorksheet(
        breaksSheet,
        [11, 12],
        13,
        12
    );

    // ==================================================
    // GENERATE AND DOWNLOAD EXCEL FILE
    // ==================================================

    const buffer =
        await workbook.xlsx.writeBuffer();

    const blob = new Blob([buffer], {

        type:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const url = URL.createObjectURL(blob);

    try {

        const link =
            document.createElement("a");

        link.href = url;

        link.download =
            `ProdTrack-Work-Break-Report-${reportDate}.xlsx`;

        document.body.appendChild(link);

        link.click();

        link.remove();

    } finally {

        setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 2000);
    }

    return records.length;
}
