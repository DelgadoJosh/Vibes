// The eight lessons, as data. Pure: every number in the text is worked out by physics.js from the lesson's own scene.
// A step is one of: { say }, { ask, options, right }, or { task, goal | test, show, then }. `goal` is a view to turn to (a rapidity);
// `after` moves your now once it's solved. `verdict` on a step answers the last prediction. `add` puts more things on the globe, `from` turns to a view when the step opens.
import * as P from './physics.js';
import { fmt } from './scene.js';

const e = (x, t) => ({ x, t }), r = P.rapidity, V6 = r(0.6), V8 = r(0.8);
const line = (name, c, v, from, to, at = e(0, 0)) => ({ type: 'path', name, c, pts: [e(at.x + v * from, at.t + from), e(at.x + v * to, at.t + to)] });
const dot = (name, c, x, t) => ({ type: 'event', name, c, x, t });
const c2 = (v) => fmt(Math.abs(v)) + 'c', near = (a, b, tol) => Math.abs(a - b) <= tol;
const clockAt = (i, phi, now) => fmt(P.atViewTime(i.pts, phi, now).tau, 1) + ' s';

const train = [line('Lamp', 0, 0, -5, 5), line('Night train', 1, 0.6, -5, 5)], half = r(0.6) / 2;
const chase = [{ type: 'flash', name: 'Beacon', c: 0, x: 0, t: 0 }, line('Scout', 1, 0.8, 0, 6)];
const lamps = [line('Harbor', 2, 0, -5, 5), dot('Port', 0, -2, 0), dot('Starboard', 1, 2, 0)], lit = (k) => fmt(Math.abs(P.boost(lamps[k], V6).t), 1);
const clocks = [line('Tower', 0, 0, 0, 7), line('Courier', 1, 0.6, 0, 7)];
const barge = [{ type: 'ruler', name: 'Barge', c: 0, x: -2, t: 0, phi: 0, len: 4 }], seen = P.rulerInView(barge[0], V6, 0), ends = [seen.left, seen.right].map((x) => P.unboost(e(x, 0), V6)), halfLong = Math.acosh(2);
const both = P.addSpeeds(0.6, 0.6), mail = [line('Harbor', 0, 0, -5, 5), line('Mailboat', 1, 0.6, -5, 5), line('Drone', 2, both, 0, 5)];
const blinks = [dot('Blink 1', 0, 0, 0), dot('Blink 2', 1, 3, 5), dot('Splash', 2, 4, 1)], gap = Math.sqrt(P.interval2(blinks[0], blinks[1])), side = P.meetingView(blinks[0], blinks[2]);
const twins = [line('Wren', 0, 0, -5, 5), { type: 'path', name: 'Lark', c: 1, pts: [e(0, -5), e(3, 0), e(0, 5)] }], ages = twins.map((t) => P.properTime(t.pts)), turn = P.boost(e(3, 0), V6).t;
const lark = (s) => s.items.find((i) => i.name === 'Lark');

export const LESSONS = [
  { id: 'views', title: 'Points of view', about: 'One trip, seen from two seats', R: 6, items: train, steps: [
    { say: 'Time runs up and space runs across. The blue Lamp stays put, so its line goes straight up; the Night train leans, because it moves right at 0.6c.' },
    { ask: 'You hop on the train. How will its line look from your seat?', options: ['Leaning even more', 'Straight up', 'Lying flat'], right: 1 },
    { task: 'Turn the crank to the right until the train stands straight up.', goal: V6, verdict: true, then: `On board, the train is what stands still. The Lamp slides away to the left at ${c2(P.speedInView(0, V6))}, and both stories are true.` },
    { task: 'Somewhere in between, the two lines lean by the same amount. Find it.', goal: half, then: `At ${c2(P.beta(half))} they part evenly, ${c2(P.speedInView(0, half))} each way. It isn’t 0.3c, and lesson 6 shows why.` },
  ] },
  { id: 'light', title: 'Light won’t tilt', about: 'Try to catch a flash', R: 6, items: chase, steps: [
    { say: 'A Beacon flashes, and light leaves both ways. A Scout sets off after it at 0.8c.' },
    { ask: 'From the Scout’s seat, how fast does the light ahead pull away?', options: ['0.2c', '1c', '1.8c'], right: 1 },
    { task: 'Ride along with the Scout: turn right to 0.8c.', goal: V8, verdict: true, then: `The Scout is standing still, and the light still leaves at ${fmt(P.speedInView(1, V8), 0)}c. Chasing it gained nothing.` },
    { task: 'Now chase the other beam. Turn left to 0.8c.', goal: -V8, then: 'Everything else swung over, but the two yellow lines never moved. Light covers one light-second per second for everyone.' },
  ] },
  { id: 'now', title: 'Whose “now”?', about: 'Two lamps, and which was first', R: 6, items: lamps, steps: [
    { say: 'Two harbor lamps, Port and Starboard, light up together. Both sit on the white line, which is your “now”.' },
    { ask: 'You sail to the right at 0.6c. Which lamp lights first, for you?', options: ['Port, on the left', 'Starboard, on the right', 'Still together'], right: 1 },
    { task: 'Turn right to 0.6c and see.', goal: V6, verdict: true, then: `Starboard lit ${lit(2)} s before your now, and Port lights ${lit(1)} s after it.` },
    { task: 'Make Port come first instead.', test: (s) => s.phi < -0.29, show: { phi: -V6 }, then: 'The same two lamps, in the opposite order. Sail the other way and your “now” tilts the other way.' },
    { say: 'Not even light could get from one lamp to the other in time, so neither can cause the other. That’s why their order is free to change, and nobody is wrong.' },
  ] },
  { id: 'clocks', title: 'Slow clocks, both ways', about: 'Each sees the other run slow', R: 6.5, items: clocks, steps: [
    { say: 'The Courier passes the Tower, and both start their clocks at zero. The beads on each line are its own seconds.' },
    { task: 'Drag the white tab on the rim up to 5 seconds, to move your “now”.', test: (s) => near(s.now, 5, 0.13), show: { now: 5 }, then: `The Tower’s clock says ${clockAt(clocks[0], 0, 5)}. The Courier’s says ${clockAt(clocks[1], 0, 5)}, so the moving clock runs slow.` },
    { ask: 'Now board the Courier, and wait until your own clock says 5. Which clock is behind?', options: ['The Courier’s, still', 'The Tower’s', 'Neither'], right: 1 },
    { task: 'Ride along with the Courier: turn right to 0.6c.', goal: V6, from: { now: 5 }, verdict: true, then: `The Courier’s clock says ${clockAt(clocks[1], V6, 5)} and the Tower’s says ${clockAt(clocks[0], V6, 5)}. From here the Tower is the slow one.` },
    { say: 'Neither clock is broken. You each compare the clocks along your own “now”, and those two lines cross the paths in different places.' },
  ] },
  { id: 'rulers', title: 'Short rulers', about: 'Measure both ends at once', R: 6, items: barge, steps: [
    { say: `A Barge is moored in the harbor, ${fmt(barge[0].len, 0)} light-seconds long. The striped band is its whole history, and the bar is the Barge right now.` },
    { ask: 'You fly past at 0.6c. How long is the Barge for you?', options: ['3.2 light-seconds', '4 light-seconds', '5 light-seconds'], right: 0 },
    { task: 'Turn right to 0.6c and read the bar.', goal: V6, verdict: true, then: `It’s ${fmt(seen.length)} long. You marked where both ends were at one moment, your “now”.` },
    { add: ends.map((p, k) => dot(['Left end', 'Right end'][k], k + 1, p.x, p.t)), task: 'Your two marks are on the glass. Turn back to rest to see them from the harbor.', goal: 0, then: `The harbor says you marked the right end ${fmt(ends[1].t - ends[0].t)} s after the left one, while you were flying to the right. You both measured properly, but not the same two events.` },
    { task: 'Find a speed that makes the Barge half as long.', test: (s) => near(P.rulerInView(s.items[0], s.phi, 0).length, 2, 0.07), show: { phi: halfLong }, then: `Half as long happens at ${fmt(P.beta(halfLong), 3)}c. That is also where clocks run at half speed.` },
  ] },
  { id: 'speeds', title: 'Adding speeds', about: '0.6c on top of 0.6c', R: 6, items: mail, view: { phi: V6 }, steps: [
    { say: 'You’re aboard the Mailboat, passing the Harbor at 0.6c. A Drone takes off ahead of you at 0.6c, by your own measure.' },
    { ask: 'How fast is the Drone, seen from the Harbor?', options: ['1.2c', '0.88c', '0.6c'], right: 1 },
    { task: 'Turn back to rest, to stand at the Harbor.', goal: 0, verdict: true, then: `The Drone does ${c2(both)}. Speeds don’t simply add: they squeeze together as they near light.` },
    { say: 'Look at the dial, where the marks crowd toward the ends. Equal turns of the crank do add up, even though speeds don’t.' },
    { task: 'Ride along with the Drone. It’s two of those same turns from the Harbor.', goal: r(both), then: `Two turns of 0.6c brought you to ${c2(both)}. A third would give ${fmt(P.addSpeeds(both, 0.6), 3)}c: always closer to light, never there.` },
  ] },
  { id: 'interval', title: 'What everyone agrees on', about: 'The distance that never changes', R: 7, items: blinks, pair: [1, 2], show: { hyper: true }, steps: [
    { say: `A firefly blinks twice. Right now the blinks are ${fmt(blinks[1].t, 0)} seconds and ${fmt(blinks[1].x, 0)} light-seconds apart.` },
    { ask: 'Turning the globe changes the time between them. What is the shortest it can get?', options: ['0 s', '4 s', '5 s'], right: 1 },
    { task: 'Turn until Blink 2 is as low as it goes.', goal: P.meetingView(blinks[0], blinks[1]), verdict: true, then: `${fmt(gap)} s, straight above the first blink. This is the firefly’s own view: both blinks happened right where it sat.` },
    { say: `Blink 2 slid along a dashed curve and never left it. All along that curve, time² − space² is ${fmt(gap * gap, 0)}: the interval, and everyone agrees on it.` },
    { task: 'The Splash is off to the side. Turn until it happens at the same moment as Blink 1.', pair: [1, 3], goal: side, then: `At ${c2(P.beta(side))} they share a moment, but no speed gives them the same place. The light lines divide the two kinds, and everyone agrees which is which.` },
  ] },
  { id: 'twins', title: 'The twins', about: 'Count the beads on each path', R: 7.5, items: twins, steps: [
    { say: 'Wren stays home. Lark flies out at 0.6c, turns around, and comes back at the same speed.' },
    { ask: 'When they meet again, who has aged more?', options: ['Wren', 'Lark', 'Both the same'], right: 0 },
    { task: 'Drag the white tab up to 5 seconds, when they meet.', test: (s) => near(s.now, 5, 0.13), show: { now: 5 }, verdict: true, then: `Wren’s clock says ${fmt(ages[0], 1)} s and Lark’s says ${fmt(ages[1], 1)} s. Lark really is younger.` },
    { task: 'But couldn’t Lark say it was Wren who moved? Ride along on Lark’s way out, at 0.6c to the right.', goal: V6, after: { now: turn }, then: `At the turn Lark’s clock says ${clockAt(twins[1], V6, turn)}, and Wren’s only ${clockAt(twins[0], V6, turn)}. But Lark’s line has a bend in it, and Wren’s hasn’t, from any view.` },
    { task: 'Now ride Lark’s way back, at 0.6c to the left.', goal: -V6, then: `Lark needs two views to stay still, and Wren needs only one. The beads still count ${fmt(ages[0], 0)} and ${fmt(ages[1], 0)}.` },
    { from: { phi: 0, now: 0 }, task: 'Drag Lark’s turning point further out, until the whole trip takes Lark 6 seconds or less.', test: (s) => !!lark(s) && P.properTime(lark(s).pts) <= 6.0001, show: { corner: ['Lark', 1, e(4, 0)] }, then: 'The further out Lark goes, the fewer beads on Lark’s line, so the less Lark ages. Between two meetings, the straight path always takes the most time.' },
  ] },
];
export const passes = (step, s) => (step.goal !== undefined ? Math.abs(s.phi - step.goal) <= 0.03 : step.test(s));
