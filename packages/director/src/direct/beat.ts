/**
 * Beats to actions: the dispatcher from a staging beat to the scene's actions.
 */
import type { Beat, Place } from "../types";
import type { BlockScene } from "./scene";
import { MOMENTARY_CAMERA, MOMENTARY_HOLD, r3 } from "./shared";
import { closest, FRONT_GESTURES, MOODS, ACTIONS } from "./vocabulary";

export function beat(this: BlockScene, b: Beat) {
  const at = this.when(b);
  const until = b.until ? this.when(b.until) : undefined;
  const all = (b.who === undefined ? [] : Array.isArray(b.who) ? b.who : [b.who]) as string[];
  // The camera can frame anything in the scene (cast, fixtures, vehicles, props); the other
  // actions are for the cast present in the block.
  const valid = b.do === "camera" ? [...this.actors.map((a) => a.id as string), ...this.propStates.keys(), ...this.photoSpots.keys()] : b.do === "wear" ? [...this.present, ...this.vehicleOf.keys(), ...this.furnitureOf.keys()] : this.present;
  for (const w of all) {
    if (valid.includes(w)) continue;
    const known = b.do === "camera" || this.kit.cast[w] ? "" : " and not in the kit";
    this.issue("error", `line ${b.line} "${b.do}": "${w}" is not in block "${this.block.id}"${known}${closest(w, valid)}`);
  }
  const who = all.filter((w) => valid.includes(w));
  if (all.length && !who.length) return;
  const one = who[0];
  for (const key of ["prop"] as const)
    if (b[key] !== undefined && !this.propStates.has(b[key] as string))
      return this.issue("error", `line ${b.line} "${b.do}": unknown prop "${String(b[key])}"${closest(String(b[key]), [...this.propStates.keys()])}`);
  switch (b.do) {
    case "walk":
    case "run": {
      // Several going to the same place stand side by side around it (left → right order kept).
      const dest = new Map<string, number>();
      if (who.length > 1) {
        const centre = this.placeX(b.to as Place, at, who[0]);
        const order = [...who].sort((a, b) => this.xAt(a, at) - this.xAt(b, at));
        const right = centre >= order.reduce((s, w) => s + this.xAt(w, at), 0) / order.length;
        const xs = [0];
        for (let i = 1; i < order.length; i++) xs.push(xs[i - 1] + this.pairGap(order[i - 1], order[i], right, right));
        const mid = (xs[0] + xs[xs.length - 1]) / 2;
        order.forEach((w, i) => dest.set(w, centre - mid + xs[i]));
      }
      // People side by side (hand in hand, arm in arm) go as one.
      const rows = new Set<string>();
      for (const w of who) {
        if (rows.has(w)) continue;
        const row = this.besideRow(w, at);
        if (row.length < 2) continue;
        const going = row.filter((id) => who.includes(id));
        const x = dest.size ? going.reduce((s, id) => s + dest.get(id)!, 0) / going.length : this.placeX(b.to as Place, at, w);
        this.walkBeside(w, x, at, b.do, until);
        for (const id of row) rows.add(id);
      }
      for (const w of who) {
        if (rows.has(w)) continue;
        const x = dest.get(w) ?? this.placeX(b.to as Place, at, w);
        this.walk(w, x, at, Math.abs(x - this.xAt(w, at)) / this.speedOf(w, b.do), { clip: b.do, ...(until !== undefined ? { until } : {}) });
      }
      break;
    }
    case "enter":
      // The first entrance of an actor is staged with the cast; a later one (back in after an
      // `exit`) comes in again, to `to` (default: where they stood before leaving).
      for (const w of who) {
        if (this.placedEnters.get(b)?.has(w)) continue;
        // Out of something they are inside (`from`: a fixture, furniture or a vehicle with a door).
        if (this.isDoorway(b.from)) {
          this.comeOut(w, b.from, at, b.to !== undefined ? this.placeX(b.to as Place, at, w) : undefined, { run: !!b.run, door: b.door !== false });
          continue;
        }
        const gone = [...this.walks].filter((k) => k.actor === w && k.t1 <= at + 1e-6).sort((p, q) => p.t1 - q.t1).pop();
        const x = b.to !== undefined ? this.placeX(b.to as Place, at, w) : (this.insideHome.get(w) ?? gone?.x0 ?? this.x0[w] ?? this.mark("center").x);
        this.insideHome.delete(w);
        this.entrance(w, x, this.enterSpec(b), at, false);
        // (Gone in through a door, back in from a side: in the picture again.)
        if (this.hiddenAt(w, at)) this.fadeTo(w, at, 1);
      }
      break;
    case "exit": {
      const rows = new Set<string>();
      for (const w of who) {
        if (rows.has(w)) continue;
        // In through the door of something (`through`), instead of out of the set.
        if (typeof b.through === "string") {
          this.goIn(w, b.through, at, { run: !!b.run, door: b.door !== false, ...(until !== undefined ? { until } : {}) });
          continue;
        }
        // Out beyond the set's edge (past what any camera on it shows).
        const W = this.kit.width ?? 1920, [bx0, , bx1] = this.setDef.bounds ?? [-400, 0, W + 400, 0];
        const half = ((this.member(w)?.rig.extent.front ?? 100) + 60) * this.scaleOf(w);
        const x = b.to === "left" ? Math.min(-500, bx0) - half : Math.max(W + 500, bx1) + half;
        // (Side by side they leave as one, a little further out so the last of them is gone too.)
        const row = this.besideRow(w, at);
        if (row.length > 1) {
          this.walkBeside(w, x + (b.to === "left" ? -1 : 1) * 80 * this.scaleOf(w), at, b.run ? "run" : "walk");
          for (const id of row) rows.add(id);
          continue;
        }
        this.walk(w, x, at, Math.abs(x - this.xAt(w, at)) / this.speedOf(w, b.run ? "run" : "walk"), { clip: b.run ? "run" : "walk" });
      }
      break;
    }
    case "face":
      for (const w of who) this.face(w, b.direction === "left" ? "left" : "right", at);
      break;
    case "look": {
      // An actor, a prop, a set mark (looked at at its height, or the horizon) or null.
      const tg = b.target as string | null | undefined;
      const mk = typeof tg === "string" && !this.actors.some((a) => a.id === tg) && !this.propStates.has(tg) && !tg.match(/^[a-z]+\d+$/) ? this.setDef.marks[tg] ?? (tg === "left" || tg === "right" ? this.mark(tg) : undefined) : undefined;
      const target = mk ? [mk.x, mk.y ?? this.setDef.ground.near - 180] : (tg ?? null);
      for (const w of who) this.push({ at: this.t(at), actor: w, action: "lookAt", target });
      break;
    }
    case "emotion":
      for (const w of who.filter((w) => this.hasControl(w, "emotion") && this.stagedEmotion(w, b.value))) this.push({ at: this.t(at), actor: w, action: "pose", control: "emotion", value: b.value, duration: 0.35 });
      break;
    case "mount":
      for (const w of who) this.mountOn(w, b.vehicle as string, at);
      break;
    case "dismount":
      for (const w of who) this.dismount(w, at);
      break;
    case "ride":
      for (const w of who) this.ride(w, b, at, until);
      break;
    case "fall":
      for (const w of who) this.fallDown(w, at, (b.side ?? b.dir) === "front" ? "front" : "back");
      break;
    case "sit":
      for (const w of who) this.sit(w, (b.on as string | undefined) ?? null, at, b.view as string | undefined, { legs: b.legs as string | undefined, hands: b.hands as "knees" | "lap" | undefined });
      break;
    case "lie":
      for (const w of who) this.lie(w, (b.on as string | undefined) ?? null, at, false, b.view as string | undefined);
      break;
    case "sleep":
      for (const w of who) this.lie(w, (b.on as string | undefined) ?? null, at, true, b.view as string | undefined);
      break;
    case "getUp":
      for (const w of who) this.getUp(w, at);
      break;
    case "fly":
      if (b.prop) this.flyProp(b.prop as string, (b.path ?? [b.to]) as (Place | [number, number])[], at, until, { bob: b.bob as number | undefined, sway: b.sway as number | undefined, hang: !!b.hang });
      else for (const w of who) this.fly(w, b.to as Place | "offLeft" | "offRight" | "up", at, until);
      break;
    case "snap":
      this.snap(b.prop as string, at);
      break;
    case "dropOn":
      if (one) this.dropOn(b.prop as string, one, at);
      break;
    case "wear": {
      // { wear: { control: pose } } or the shorthand { control, value }.
      const items = (b.wear as Record<string, string> | undefined) ?? (b.control ? { [b.control as string]: b.value as string } : {});
      if (!Object.keys(items).length) this.issue("error", `line ${b.line}: "wear" needs \`wear: { control: pose }\``);
      for (const w of who) this.wear(w, items, at);
      break;
    }
    case "gesture":
      for (const w of who) {
        // Phone, smoke, drink with a held prop that has contact points: fitted to the body.
        if (this.useForGesture(w, b.clip as string, at, until)) continue;
        // Seated on a 2.5D rig the arms are set by the sit (a clip cannot move them): its arm keys
        // are played as moves of the arms instead.
        if (this.is3d(w) && this.pose3d.has(w) && this.gestureSeated(w, b.clip as string, at, until)) continue;
        // Standing on a 2.5D rig: the clip moves the arms (its angles add to the 3D poses, so those
        // are held at rest meanwhile, and nothing else moves those arms).
        if (this.is3d(w)) this.clearArms(w, b.clip as string, at, until);
        const fg = FRONT_GESTURES[b.clip as string];
        // From the front, these are hand positions (resolved on the posed face after staging).
        if (fg && this.viewAt(w, at) === "front") this.pendingGestures.push({ actor: w, clip: b.clip as string, at, until: until ?? at + fg.hold });
        else {
          this.play(w, b.clip as string, at - 0.1, until ? until - at + 0.1 : undefined);
          if (b.clip === "jump") this.sfx("jump", at);
        }
      }
      break;
    case "hands":
      for (const w of who) this.handsOn(w, b.on as string, at);
      break;
    case "hit":
      if (one) this.hit(one, b.target as string, at, { ko: !!b.ko, until });
      break;
    case "give":
      if (one) this.give(one, b.to as string, b.prop as string, at);
      break;
    case "highFive":
      if (who.length === 2) this.highFive(who[0], who[1], at);
      else this.issue("error", `line ${b.line} "highFive": needs two people in "who"`);
      break;
    case "hug":
      if (who.length === 2) this.hug(who[0], who[1], at, until ?? at + 1.8);
      else this.issue("error", `line ${b.line} "hug": needs two people in "who"`);
      break;
    case "carry":
      if (one) this.carry(one, b.target as string, at, until);
      break;
    case "cradle":
      if (one) this.cradle(one, b.target as string, at, until);
      break;
    case "hide":
      for (const w of who) this.hide(w, b.behind as string, at, until);
      break;
    case "use":
      if (one) this.use(one, b.prop as string, (b.at ?? {}) as Record<string, string>, at, until, b.hands !== false);
      break;
    case "take":
      // With a prop: taken from where it hangs; without: a (double) take, a reaction.
      if (b.prop !== undefined) {
        if (one) this.take(one, b.prop as string, at);
      } else for (const w of who) this.reaction(w, at, { double: !!b.double, target: b.target, line: b.line });
      break;
    case "putBack":
      if (one) this.putBack(one, b.prop as string, at);
      break;
    case "peek":
      for (const w of who) this.peek(w, at, until);
      break;
    case "sound": {
      // A sound of the kit by name, or a file.
      const name = (b.name ?? b.src) as string | undefined;
      if (!name) this.issue("error", `line ${b.line}: "sound" needs a "name" (kit sound) or a "src"`);
      else if (this.kit.sounds?.[name]) this.sfx(name, at, b.volume as number | undefined);
      else if (b.src) this.push({ at: this.t(at), action: "sound", audio: b.src as string, ...(b.volume !== undefined ? { volume: b.volume } : {}) });
      else this.issue("error", `line ${b.line}: unknown sound "${name}"${closest(name, Object.keys(this.kit.sounds ?? {}))}`);
      break;
    }
    case "freeze": {
      // Held on one drawing (pose, place, face, blinks, what they hold) until `until` (or `duration`, default 1.5 s).
      const d = r3(Math.max(1 / (this.kit.fps ?? 30), (until ?? at + ((b.duration as number | undefined) ?? 1.5)) - at));
      for (const w of who) {
        this.freezes.push({ actor: w, t0: at, t1: at + d });
        this.push({ at: this.t(at), actor: w, action: "freeze", duration: d });
      }
      break;
    }
    case "quiet": {
      // A sleeper stops snoring: no Zzz until `until` (or `duration`; else until they wake).
      const end = until ?? (b.duration !== undefined ? at + (b.duration as number) : Infinity);
      for (const w of who) {
        const rest = this.restAt(w, at);
        if (rest?.sleep && (rest.slept ?? rest.t0) <= at + 1e-6) this.quiets.push({ actor: w, t0: at, t1: end });
        else this.issue("warning", `line ${b.line}: ${w} is not asleep to go "quiet" (put them to "sleep" first)`);
      }
      break;
    }
    case "fx":
      // At someone, at a prop (following it), at a scene point [x, y], or at a mark.
      if (one) this.push({ at: this.t(at - 0.05), action: "fx", type: b.type, actor: one, ...(b.type === "dust" ? { anchor: "origin" } : {}) });
      else if (b.prop) this.push({ at: this.t(at - 0.05), action: "fx", type: b.type, prop: b.prop, scale: (b.scale as number | undefined) ?? 1.2 });
      else if (Array.isArray(b.at)) this.push({ at: this.t(at - 0.05), action: "fx", type: b.type, x: (b.at as number[])[0], y: (b.at as number[])[1], scale: (b.scale as number | undefined) ?? 1.4 });
      else {
        // At a mark: at its height when it has one (a place on the far ground, a window), else in
        // the air above the near ground.
        const place = (b.at as Place | undefined) ?? "center";
        const y = this.markOf(place)?.y ?? this.setDef.ground.near - Math.round((this.kit.height ?? 1080) * 0.48);
        this.push({ at: this.t(at - 0.05), action: "fx", type: b.type, x: this.placeX(place, at), y, scale: (b.scale as number | undefined) ?? 1.4 });
      }
      break;
    case "view":
      for (const w of who) this.view(w, b.value as string, at);
      break;
    case "hold":
      // With a prop: held up in front of the chest; without: two people holding hands.
      if (b.prop) {
        if (one) this.holdProp(one, b.prop as string, at, until);
      } else this.hold(who, at, (b.view as "profile" | "back") ?? "profile", b.arms === "linked" ? "linked" : "hands");
      break;
    case "release": {
      // Whoever held their hand lets go too, and steps back with them.
      const freed = new Set(who);
      for (const w of who) for (const p of this.releaseHands(w, at)) freed.add(p);
      this.stepApart([...freed], at);
      break;
    }
    case "cross":
      this.cross(who, b.to as string, at, until ?? at + 8);
      break;
    case "pick": {
      const prop = b.prop as string;
      const px = this.propX(prop, at);
      let t = at;
      if (Math.abs(px - this.xAt(one, at)) > 60 * this.scaleOf(one)) {
        // Walks over beforehand (as far as the block allows: else the grab waits for the arrival).
        const side = px > this.xAt(one, at) ? -1 : 1;
        const dur = Math.abs(px + side * 50 - this.xAt(one, at)) / this.speedOf(one, "walk");
        t = Math.max(at, this.walk(one, px + side * 50, at - dur, dur));
      }
      this.grab(one, prop, t);
      break;
    }
    case "drop": {
      const prop = b.prop as string;
      // Put down in front (the way they face).
      const x = this.xAt(one, at) + (this.facing(one, at) ? 1 : -1) * 60 * this.scaleOf(one);
      this.release(prop, at);
      const s = this.depthAt(one, at);
      this.propKeys(prop, [[at, x, this.groundY(one, at) - this.propStates.get(prop)!.radius * s, s]]);
      break;
    }
    case "throw":
      this.throwProp(one, b.prop as string, at, b.to as Place | undefined);
      break;
    case "roll":
      this.roll(b.prop as string, b.to as Place, at, until ?? at + 2.5);
      break;
    case "dribble":
      this.dribble(one, b.prop as string, at, until ?? at + 3);
      break;
    case "vehicle":
      this.vehicle(b, at, until);
      break;
    case "fixture":
      this.fixture(String(b.id), b.value, at, b.done === true);
      break;
    case "press":
      if (one) this.press(one, b, at, until);
      break;
    case "camera":
      {
        // A momentary move (a crash zoom, a whip pan, a shake) hands the picture back 2.5 s on, unless timed.
        const momentary = MOMENTARY_CAMERA.includes(b.type as string);
        const end = until ?? (b.duration !== undefined ? at + (b.duration as number) : momentary ? at + MOMENTARY_HOLD : b.type === "reaction" ? at + 1.5 : at);
        this.camBeats.push([at, end, momentary]);
      }
      this.camera({ type: b.type as string, who: b.who as string[] | string, mark: b.mark as string | undefined, to: b.to as string | undefined, duration: until !== undefined ? until - at : (b.duration as number | undefined), amount: b.amount as number | undefined, ...(b.cut !== undefined ? { cut: !!b.cut } : {}), ...(b.lock !== undefined ? { lock: b.lock as boolean | number } : {}) }, at);
      break;
    case "light": {
      const d = r3(until ? until - at : 2);
      const mood = b.mood ? MOODS[b.mood as string] : undefined;
      if (b.mood && !mood) this.issue("error", `unknown light mood "${String(b.mood)}"${closest(String(b.mood), Object.keys(MOODS))}`);
      if (mood) {
        // A light change right at the start of the block is the block's mood, not a transition.
        this.applyMood(b.mood as string, at, at - this.t0 < 0.3 ? 0 : d);
      } else this.push({ at: this.t(at), action: "light", channel: b.channel, value: b.value, duration: d });
      break;
    }
    default:
      this.issue("error", `line ${b.line}: unknown action "${b.do}"${closest(b.do, ACTIONS)}`);
  }
}
