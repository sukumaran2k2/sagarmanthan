import cron from 'node-cron';
import sql from 'mssql';
import { pool } from '../db.js';
import { dueSnapshotMonth, previousMonth, SNAPSHOT_DAY, SNAPSHOT_HOUR, SNAPSHOT_TIME_ZONE } from './hrSnapshotPeriod.js';

// Main run: the 10th at 23:00 IST, for the previous month
const CRON_EXPRESSION = `0 ${SNAPSHOT_HOUR} ${SNAPSHOT_DAY} * *`;
// Safety net: every hour at :30 (IST). It does nothing before the 10th, 23:00, and only one
// cheap SELECT once the month is taken, so a failed or missed run is retried within the hour
// instead of waiting for the next server restart.
const RETRY_CRON_EXPRESSION = '30 * * * *';
const CATCH_UP_DELAY_MS = 60 * 1000;

const label = ({ year, month }) => `${year}-${String(month).padStart(2, '0')}`;

let running = false; // one run at a time inside this process (the procedure locks across servers)

// Returns { result: TAKEN | ALREADY_TAKEN | BUSY, snapshot_rows, contract_rows }
export async function runHrMonthlySnapshot({ year, month, source = 'SCHEDULED', force = false, userId = null }) {
    const conn = await pool;
    const request = conn.request();
    request.timeout = 10 * 60 * 1000; // the copy can take longer than the pool's default request timeout
    request.input('year', sql.Int, year);
    request.input('month', sql.Int, month);
    request.input('source', sql.NVarChar(20), source);
    request.input('force', sql.Bit, force ? 1 : 0);
    request.input('userId', sql.Int, userId);
    const result = await request.execute('dbo.usp_hr_monthly_snapshot');
    return result.recordset?.[0] ?? { result: 'UNKNOWN' };
}

// Run row for the month, or null
export async function getHrSnapshotRun({ year, month }) {
    const conn = await pool;
    const result = await conn.request()
        .input('year', sql.Int, year)
        .input('month', sql.Int, month)
        .query(`
            SELECT snapshot_year, snapshot_month, status, source, snapshot_rows, contract_rows,
                   started_at, finished_at, message
            FROM dbo.tbl_hr_snapshot_run
            WHERE snapshot_year = @year AND snapshot_month = @month
        `);
    return result.recordset[0] ?? null;
}

export async function listHrSnapshotRuns() {
    const conn = await pool;
    const result = await conn.request().query(`
        SELECT snapshot_year, snapshot_month, status, source, snapshot_rows, contract_rows,
               started_at, finished_at, message, triggered_by
        FROM dbo.tbl_hr_snapshot_run
        ORDER BY snapshot_year DESC, snapshot_month DESC
    `);
    return result.recordset;
}

async function takeMonth(period, reason) {
    if (!period) return; // nothing due before the 10th, 23:00
    if (running) return;
    running = true;
    try {
        // Skip a month already taken
        const run = await getHrSnapshotRun(period);
        if (run?.status === 'SUCCESS') {
            if (reason !== 'hourly retry') {
                console.log(`HR snapshot ${label(period)} already taken (${run.source}); skipped (${reason})`);
            }
            return;
        }

        const outcome = await runHrMonthlySnapshot({ ...period, source: 'SCHEDULED' });
        if (outcome.result === 'TAKEN') {
            console.log(`HR snapshot ${label(period)} taken (${reason}): ${outcome.snapshot_rows} rows, ${outcome.contract_rows} contract rows`);
        } else if (outcome.result === 'ALREADY_TAKEN') {
            console.log(`HR snapshot ${label(period)} already taken by another server; skipped (${reason})`);
        } else if (outcome.result === 'BUSY') {
            console.log(`HR snapshot ${label(period)} skipped (${reason}): another run holds the lock`);
        } else {
            console.warn(`HR snapshot ${label(period)} returned ${outcome.result} (${reason})`);
        }
    } catch (err) {
        // Logged; the hourly retry tries again
        console.error(`HR snapshot ${label(period)} failed (${reason}):`, err.message);
    } finally {
        running = false;
    }
}

export function scheduleHrMonthlySnapshot() {
    if (String(process.env.HR_SNAPSHOT_ENABLED ?? 'true').toLowerCase() === 'false') {
        console.log('HR monthly snapshot is switched off (HR_SNAPSHOT_ENABLED=false)');
        return;
    }

    // The 23:00 run asks for the previous month directly: if the timer fired a few ms early
    // (22:59:59 IST), dueSnapshotMonth() would still say "not due" and the run would be skipped.
    cron.schedule(CRON_EXPRESSION, () => takeMonth(previousMonth(), 'monthly schedule'), { timezone: SNAPSHOT_TIME_ZONE });
    cron.schedule(RETRY_CRON_EXPRESSION, () => takeMonth(dueSnapshotMonth(), 'hourly retry'), { timezone: SNAPSHOT_TIME_ZONE });

    // Catch up if this month's run was missed while the server was down
    setTimeout(() => takeMonth(dueSnapshotMonth(), 'start-up catch-up'), CATCH_UP_DELAY_MS).unref();

    // console.log(`HR monthly snapshot scheduled: day ${SNAPSHOT_DAY}, ${String(SNAPSHOT_HOUR).padStart(2, '0')}:00 ${SNAPSHOT_TIME_ZONE}`);
}