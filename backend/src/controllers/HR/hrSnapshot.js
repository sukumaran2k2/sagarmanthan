import { runHrMonthlySnapshot, listHrSnapshotRuns } from "../../jobs/hrMonthlySnapshot.js";
import { parseSnapshotPeriod, isPastMonth } from "../../jobs/hrSnapshotPeriod.js";

async function getSnapshotRuns(req, res) {
    try {
        res.json(await listHrSnapshotRuns());
    } catch (err) {
        console.error("Error fetching HR snapshot runs:", err);
        res.status(500).json({ message: "Error occurred while fetching HR snapshot runs" });
    }
}

// Body: { year, month, force }
async function runSnapshot(req, res) {
    const period = parseSnapshotPeriod(req.body?.year, req.body?.month);
    if (!period) return res.status(400).json({ message: "Invalid year or month." });
    // Today's data would be saved under a month that has not ended yet
    if (!isPastMonth(period)) {
        return res.status(400).json({ message: "Only a month that has ended can be snapshotted." });
    }

    try {
        const outcome = await runHrMonthlySnapshot({
            ...period,
            source: "MANUAL",
            force: req.body?.force === true,
            userId: Number(req.user?.userId) || null,
        });
        if (outcome.result === "BUSY") {
            return res.status(409).json({ ...outcome, message: "A snapshot is already running. Try again in a minute." });
        }
        res.json(outcome);
    } catch (err) {
        console.error("Error taking HR snapshot:", err);
        res.status(500).json({ message: "Error occurred while taking the HR snapshot" });
    }
}

export default { getSnapshotRuns, runSnapshot };