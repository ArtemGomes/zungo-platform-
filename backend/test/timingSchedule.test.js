const test = require("node:test");
const assert = require("node:assert/strict");

test("timing schedule: shifts, fixed times, gaps, overlaps, midnight", async () => {
  const s = await import("../../frontend/src/timingSchedule.js");
  const b = (id, start, dur) => ({ id, start, dur });
  const view = (l) => s.schedule(l).map((r) => [r.from == null ? null : s.hhmm(r.from), r.to == null ? null : s.hhmm(r.to), r.gap, r.over]);
  assert.deepEqual(view([b(1, 870, 50), b(2, null, 30), b(3, null, 50)]), [["14:30", "15:20", 0, 0], ["15:20", "15:50", 0, 0], ["15:50", "16:40", 0, 0]]);
  assert.deepEqual(view([b(1, 870, 65), b(2, null, 30), b(3, null, 50)])[2][0], "16:05", "подовжили на 15 — решта посунулась");
  assert.deepEqual(view([b(1, 1200, 90), b(2, 1260, 20)])[1], ["21:00", "21:20", 0, 30], "торт прив'язаний і накладається");
  assert.deepEqual(view([b(1, 870, 30), b(2, 960, null), b(3, 1000, null)]), [["14:30", "15:00", 0, 0], ["16:00", "16:40", 60, 0], ["16:40", null, 0, 0]], "без тривалості — до наступного");
  assert.deepEqual(view([b(1, 960, null), b(2, null, 20)])[1], [null, null, 0, 0], "час невідомий, а не вигаданий");
  assert.deepEqual(["13:30", "13.30", "1330", "9:05", "9", "25:00", "12:75", "", "аб"].map(s.parseTime), [810, 810, 810, 545, 540, null, null, null, null]);
  const night = s.schedule([b(1, 1410, 50), b(2, 30, 60)]);
  assert.equal(night[1].from, 1470); assert.equal(night[1].gap, 10);
  assert.equal(s.itemTime(15, { from: 1430, to: 1500 }).out, false); assert.equal(s.itemTime(600, { from: 870, to: 900 }).out, true);
  const list = [b("a", 600, 10), b("c", null, 10)];
  assert.deepEqual(s.keepStart(list, [list[1], list[0]]).map((x) => x.start), [600, null]);
  const days = [{ blocks: [b(1, 1080, 420)] }, { blocks: [b(1, 540, 60)] }];
  assert.deepEqual(s.whereNow("2027-08-19", days, new Date(2027, 7, 20, 0, 30)), { day: 0, now: 1470 }, "після півночі ще перший день");
  assert.deepEqual(s.whereNow("2027-08-19", days, new Date(2027, 7, 20, 9, 10)), { day: 1, now: 550 });
  assert.equal(s.whereNow("2027-08-19", days, new Date(2027, 7, 18, 12, 0)), null);
  assert.equal(s.daysBetween("2027-03-27", "2027-03-29"), 2, "перехід на літній час");
});
