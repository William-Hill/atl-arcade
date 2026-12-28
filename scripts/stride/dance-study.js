// Flat 60 Hz player replay. The scoring clock, transitions and contact passes
// are the game's. At rest in this frame +X is forward and +Z is right.
import { Matrix3, Vector3 } from "three";
import { loadSkaterModel } from "../../src/render/skater-model.js";
import { createSkaterView } from "../../src/render/skater-view.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { FLAT_GROUND } from "../../src/sim/skate/controller.js";
import { createSkater, stepSkater } from "../../src/sim/skate/skater.js";
import { createOneButton, oneButtonFrame } from "../../src/input/one-button.js";
import { supportProbe } from "./replay.js";

const sides = ["Left", "Right"];
const min = values => Math.min(...values);
const max = values => Math.max(...values);
const span = values => max(values) - min(values);
const peak = (frames, fn) => frames.reduce((a,b) => fn(a) >= fn(b) ? a : b);
const world = bone => bone.getWorldPosition(new Vector3());

// Split each rigid wheel band into fore/aft and inboard/outboard quadrants.
// Report centroid distances and a conservative enclosing sphere gap. Compact
// feet lack urethane materials, so their bottom 20 mm are only proxies.
function trucks(model, foot) {
  const gap = supportProbe(model, foot);
  const samples = [];
  for (const mesh of model.skinnedMeshes) {
    if (model.controls && !mesh.material.name.includes("urethane")) continue;
    const index = mesh.skeleton.bones.indexOf(foot);
    if (index < 0) continue;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const inverse = mesh.skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix);
    for (let i = 0; i < position.count; i++) {
      if (skinWeight.getX(i) === 1 && skinIndex.getX(i) === index) {
        samples.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(inverse).applyMatrix4(foot.matrixWorld));
      }
    }
  }
  const floor = min(samples.map(p => p.y));
  const band = samples.filter(p => model.controls || p.y <= floor + 0.02);
  const mid = k => (min(band.map(p => p[k])) + max(band.map(p => p[k]))) / 2;
  const x = mid("x"), z = mid("z");
  const wheels = [0,1,2,3].map(i => {
    const points = band.filter(p => 2 * Number(p.x > x) + Number(p.z > z) === i);
    if (!points.length) throw Error("Missing wheel quadrant");
    const p = points.reduce((v,q) => v.add(q), new Vector3()).divideScalar(points.length);
    const radius = max(points.map(q => q.distanceTo(p)));
    return { local: foot.worldToLocal(p), radius };
  });
  const axis = new Vector3(1,0,0).transformDirection(foot.matrixWorld.clone().invert());
  return () => {
    const tires = wheels.map(w => ({ p: w.local.clone().applyMatrix4(foot.matrixWorld), radius: w.radius }));
    const axles = [0,2].map(i => tires[i].p.clone().lerp(tires[i+1].p, 0.5));
    return { gap: gap(), tires, axles, center: axles[0].clone().lerp(axles[1],0.5),
      axis: axis.clone().transformDirection(foot.matrixWorld) };
  };
}

function summarize(frames, awards, beat, skater, issue) {
  const seam = awards[0].tick;
  const cycle = frames.filter(f => f.t >= seam && f.t < awards.at(-1).tick);
  const at = f => (f.t - seam) / beat;
  const when = fn => at(peak(cycle, fn));
  const cross = [];
  const sep = f => f.l[0].center.z - f.l[1].center.z;
  for (const [i,f] of frames.entries()) {
    const [a,b] = f.l;
    f.truck = min(a.axles.flatMap(u => b.axles.map(v => u.distanceTo(v))));
    f.tire = min(a.tires.flatMap(u => b.tires.map(v => u.p.distanceTo(v.p) - u.radius - v.radius)));
    f.base = (a.center.z + b.center.z) / 2;
    f.support = min([a.gap,b.gap]);
    const last = frames[i-1];
    if (!last) continue;
    if (f.t >= seam && f.t < awards.at(-1).tick && (sep(f)>0) !== (sep(last)>0)) {
      const front = a.center.x > b.center.x ? 0 : 1;
      cross.push({ beat:at(f), front:sides[front], opening:sep(f)<0, lift:f.l[front].gap, truck:f.truck });
    }
    for (const [j,l] of f.l.entries()) {
      const prev = last.l[j];
      const delta = l.center.clone().sub(prev.center);
      l.slip = 60 * Math.abs(delta.z*l.axis.x - delta.x*l.axis.z) / Math.hypot(l.axis.x,l.axis.z);
      l.speed = 60 * l.hand.distanceTo(prev.hand);
      l.accel = 3600 * l.hand.clone().add(frames[i-2]?.l[j].hand ?? prev.hand).addScaledVector(prev.hand,-2).length();
    }
  }
  const counts = issue !== 631 ? undefined : Array.from({length:8},(_,i) => {
    const j = (Math.floor(i/2) + Number(skater === "nia")) % 2;
    const tick = i===7 ? awards.at(-1).tick : seam + Math.round((i+1)*beat);
    const f = frames.find(f => f.t === tick);
    const prev = frames.find(f => f.t === seam + Math.round(i*beat));
    const behind = f => f.l[1-j].center.x - f.l[j].center.x;
    const width = Math.abs(sep(f)) - Math.abs(sep(prev));
    const back = behind(f) - behind(prev);
    const turn = f => f.l[j].arm.x - f.l[1-j].arm.x;
    const window = cycle.filter(f => Math.abs(at(f)-i-1) < 0.45);
    return { count:i+1, moving:sides[j], matches:i%2 ? width<0 && back<0 : width>0 && back>0,
      width, back, slip:f.l[1-j].slip, support:f.l[1-j].gap, clearance:f.l[j].gap, shoulder:turn(f),
      peakDelay:i%2 ? null : at(peak(window,turn))-i-1 };
  });
  const measurements = sides.map((side,j) => {
    const sign = 2*j-1;
    const l = f => f.l[j];
    const wrist = f => l(f).hand.z;
    const reversals = cycle.filter(f => {
      const k = f.t - frames[0].t;
      return (wrist(f)-wrist(frames[k-1]))*(wrist(frames[k+1])-wrist(f)) < 0;
    });
    const hip = peak(cycle, f => sign*(f.hips.z - f.base));
    const turns = issue!==621 && issue!==623 ? undefined : [1,-1].map(s => {
      const h = when(f => s*(f.hips.z - f.base));
      const w = when(f => s*wrist(f));
      return { hip:h, wrist:w, lag:(w-h+3)%2-1 };
    });
    return { side, lift:when(f => l(f).gap), height:max(cycle.map(f => l(f).gap)),
      hipOffset:hip.hips.z-l(hip).center.z, loadedGap:l(hip).gap, turns,
      shoulderSpan:span(cycle.map(f => l(f).arm.z-f.base)), dip:when(f => -l(f).arm.y),
      seamSpeed:awards.map(a => l(frames[a.tick-frames[0].t]).speed),
      reversal:reversals.map(f => [at(f),l(f).accel]) };
  });
  const summary = rows => ({
    minSupport:min(rows.map(f => f.support)), maxSupport:max(rows.map(f => f.support)),
    minTruck:min(rows.map(f => f.truck)), tireMargin:min(rows.map(f => f.tire)),
    maxWrist:max(rows.flatMap(f => f.l.map(l => l.speed))),
  });
  return { awards, exit:frames.at(-1).clip, cross, counts, measurements,
    hipSpan:span(cycle.map(f => f.hips.z-f.base)), dip:when(f => -f.hips.y),
    entry:summary(frames.filter(f => f.t>=0 && f.t<beat)),
    steady:summary(cycle), release:summary(frames.filter(f => f.t>=awards.at(-1).tick)) };
}

export function tap(skater, index) {
  const ctx = { state:"ground", skater };
  let state = createOneButton();
  for (let i=1; i<=index; i++) {
    state = oneButtonFrame(state,{ style1:true },ctx,i).ob;
    const result = oneButtonFrame(state,{ style1:false },ctx,i+0.05);
    if (i===index) return result.frame;
    state = result.ob;
  }
}

// Capture armature axes for the existing #504 numerical gate. Its coordinate
// order is left, back, up. Only rotations and joint positions leave the page.
function skeleton(model) {
  const bones = model.skinnedMesh.skeleton.bones;
  const name = b => b.name.replace(/^mixamorig[:_]?/, "");
  const names = bones.map(name);
  return {
    names, parents:bones.map(b => bones.includes(b.parent) ? name(b.parent) : null),
    sample:() => bones.map(b => {
      const r = new Matrix3().setFromMatrix4(b.matrixWorld);
      const v = r.elements;
      const s = 1/Math.hypot(v[0],v[1],v[2]);
      const p = world(b);
      return [-v[2]*s,-v[5]*s,-v[8]*s,-v[0]*s,-v[3]*s,-v[6]*s,v[1]*s,v[4]*s,v[7]*s,-p.z,-p.x,p.y];
    }),
  };
}

export async function study(skater, small, issue, trial, bpms) {
  const danceTrial = trial === "source" ? "surf-source" : (trial ? "1" : null);
  const [clip,button,dir] = {
    621:["jamgroove","style1",null], 623:["jamstep","style1","d"],
    626:["swagsurf","style1",skater==="nia"?"u":"n"], 627:["crisscross","style2","n"],
    631:["atlrydin","style2","u"],
  }[issue];
  const target = "dance_"+clip;
  // A respawn does not make a reused mixer identical to a fresh player.
  // Share only the parsed asset cache, never a live player or its probes.
  let duration, bind;
  async function freshPlayer() {
    const model = await loadSkaterModel(skater,null,{ small, chase:true, danceTrial });
    model.root.updateMatrixWorld(true);
    const rig = skeleton(model);
    bind ??= { rest:rig.sample(), names:rig.names, parents:rig.parents };
    duration ??= model.animations.find(c => c.name===target).duration;
    const bone = n => model.skinnedMesh.skeleton.bones.find(b => b.name.endsWith(n));
    const probes = sides.map(side => trucks(model, bone(side+"Foot")));
    const view = createSkaterView({ footIk:!small, sampleGround:FLAT_GROUND.sampleGround });
    view.attachModel(model);
    return { view, rig, bone, probes };
  }
  const runs = [], samples = [];
  const slots = [];
  // Exercise the actual selector releases as well as the directional slots.
  if (issue === 631) {
    for (const [index, expected, ticks, points] of [[9, "dance_atlrydin", 288, 600], [10, "dance_sitspin", 36, 160]]) {
      for (const oneButton of [false, true]) {
        const { view } = await freshPlayer();
        const env = { skater, bpm:100, skate:skateFor(bodyFor(skater)), tricks:{ oneButton } };
        let state = { ...createSkater(null), speed:10 };
        view.respawn(state);
        const press = oneButton ? tap(skater, index) : { style2:true, flick:{ style2:index === 9 ? "u" : "d" } };
        for (let t=0; t<=ticks; t++) {
          state = stepSkater(state,t ? { push:t>72 && t<220 } : press,1/60,FLAT_GROUND,env);
          view.sync(state,1/60,{ time:state.tick/60,bpm:100 });
          if (t<ticks && (view.clip!==expected || state.justStyled)) throw Error([expected,t,view.clip]);
        }
        if (state.justStyled?.points!==points) throw Error("Wrong award for "+expected);
        slots.push({ oneButton,index,expected,ticks,points });
      }
    }
  }
  for (const bpm of bpms) for (const approach of [0,32,58]) {
    const { view, rig, bone, probes } = await freshPlayer();
    const env = { skater,bpm,skate:skateFor(bodyFor(skater)),tricks:dir!==null };
    // Keep the six-beat 90 BPM Coast run rolling through the 45-tick exit.
    const speed = issue===626 && bpm===90 && !approach ? 11 : 10;
    let state = { ...createSkater(null),speed };
    view.respawn(state);
    const frames = [], awards = [], poses = [];
    const beat = 3600/bpm, beats = issue===631 ? 8 : 2;
    const loops = issue===626 ? 3 : 2;
    const end = Math.ceil(beats*beat)*loops;
    let loaded;
    for (let t=-(approach||36); t<end+45; t++) {
      const input = { push:(approach>0 && t<0) || (beats===8 && t>=3*beat && t<15*beat),
        [button]:t>=0 && t<end-beat, flick:t===0 && dir ? { [button]:dir } : null };
      state = stepSkater(state,input,1/60,FLAT_GROUND,env);
      view.sync(state,1/60,{ time:state.tick/60,bpm });
      if (t < -2) continue;
      view.group.updateMatrixWorld(true);
      const origin = new Vector3(...state.position);
      const hips = world(bone("Hips")).sub(origin);
      const l = sides.map((s,i) => ({ ...probes[i](), ankle:world(bone(s+"Foot")).sub(origin),
        hand:world(bone(s+"Hand")).sub(origin), arm:world(bone(s+"Arm")).sub(origin) }));
      if (t===-1) {
        const [a,b] = l.map(x => x.ankle);
        loaded = sides[Number(Math.abs(a.y-b.y)>0.02 ? a.y>b.y : a.distanceToSquared(hips)>b.distanceToSquared(hips))];
      }
      if (state.justStyled) awards.push({ tick:t,points:state.justStyled.points });
      if (t>=0 && t<end && view.clip!==target) throw Error([target,t,view.clip]);
      frames.push({ t,hips,l,clip:view.clip });
      if (t>=0 && t%2===0) poses.push({ t,pose:rig.sample(),gaps:l.map(x=>x.gap) });
    }
    if (awards.length!==loops) throw Error(JSON.stringify({issue,bpm,awards}));
    runs.push({ bpm,approach,loaded,...summarize(frames,awards,beat,skater,issue) });
    if (poses.length) samples.push({ bpm, approach, poses, seam:awards[0].tick, end:awards.at(-1).tick });
  }
  return { skater,small,issue,trial,target,duration,runs,slots,gate:{ ...bind,samples } };
}
