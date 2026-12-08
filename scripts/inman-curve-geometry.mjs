import { readFileSync } from "node:fs";
import { cumulative, ribbonEdges, slicePolyline } from "../src/level/geo/bridges.js";
import { piecePoints, rampMesh, sidewalkLayout } from "../src/level/geo/curbs.js";
import { flatPolygon, stripMesh } from "../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { surfaceTop } from "../src/level/geo/geo-ground.js";
import { INMAN_CURVE_METERS, INMAN_CURVE_START, INMAN_CURVE_TOWNHOMES, inmanCurvePropFilter } from "../src/level/geo/inman-curve-route.js";
import { INMAN_JUNCTION, INMAN_JUNCTION_ROADS, INMAN_JUNCTION_WALKS, withInmanJunction } from "../src/level/geo/inman-junction.js";
import { INMAN_WAY_METERS, INMAN_WAY_START, inmanWayTreeFilter } from "../src/level/geo/inman-way-route.js";
import { streetJunctions } from "../src/level/geo/junctions.js";
import { levelProps } from "../src/level/geo/props.js";
import { buildingSpan, drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { isTreeKind, treeKindFor, treeTemplate } from "../src/level/geo/trees.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../levels/beltline-eastside/${name}.json`, import.meta.url)));
const level = withInmanJunction({ ...read("level"), canopy: read("canopy") });
const way = (id) => level.strips.find((strip) => strip.id === id);
const trail = way(FREEDOM_SOUTH_TRAIL);
const roads = [...INMAN_JUNCTION_ROADS.slice(1), "inman-way-far-curve"].map(way);
const walks = [...INMAN_JUNCTION_WALKS, "w282324122"].map(way);
const terrain = terrainOf(level);
const xz = ([x, , z]) => [x, z];
const station = ([x, z]) => projectOnLine(trail.points, x, z).s;
const start = station(xz(INMAN_CURVE_START.position));
const previousStart = station(xz(INMAN_WAY_START.position));
const first = previousStart + INMAN_WAY_METERS + 0.13 - start;
const end = INMAN_CURVE_METERS + 1.3;
const half = trail.width / 2;
const trailY = surfaceTop(level, "trail");
const streetY = surfaceTop(level, "street");
const sidewalkY = surfaceTop(level, "sidewalk");

function along(s, n) {
  const [x, z] = pointAt(trail.points, start + s);
  const [ax, az] = pointAt(trail.points, start + s - 0.12);
  const [bx, bz] = pointAt(trail.points, start + s + 0.12);
  const span = Math.hypot(bx - ax, bz - az);
  return [x - (bz - az) * n / span, z + (bx - ax) * n / span];
}

function ground([x,z], rise = 0) {
  return [x, terrain.height(x,z) + rise, z];
}

function drape(mesh, offset = 0) {
  const { positions, indices } = drapeMesh(mesh, terrain);
  return { positions: Array.from(positions, (n,i) => i % 3 === 1 ? n + offset : n), indices: Array.from(indices) };
}

function ribbon(from,to,lo,hi,y) {
  const count = Math.ceil((to-from)/0.61);
  const a = [], b = [];
  for (let i=0;i<=count;i++) {
    const s=from+(to-from)*i/count;
    a.push(along(s,lo(s)));
    b.unshift(along(s,hi(s)));
  }
  return drape(flatPolygon(a.concat(b),[],y));
}

function local(points, maxDistance) {
  const total = cumulative(points).at(-1);
  const chunks = [];
  let from = null;
  for (let i=0;i<=Math.ceil(total/0.8);i++) {
    const value = Math.min(i*0.8,total);
    const {s,d} = projectOnLine(trail.points,...pointAt(points,value));
    const here = s >= start - 12 && s <= start + end + 14 && d < maxDistance;
    if (here && from === null) from = value;
    if ((!here || value === total) && from !== null) {
      if (value-from > 0.25) chunks.push(slicePolyline(points,from,value));
      from = null;
    }
  }
  return chunks;
}

const slabs = [];
for (let s=first;s<end;s+=4.36) slabs.push(ribbon(s+0.008,Math.min(s+4.35,end),()=>-half,()=>half,trailY+0.042));
const seams = ribbon(first,end,()=>-half,()=>half,trailY+0.035);
const sawcut = ribbon(first+0.01,end-0.02,()=>-0.006,()=>0.007,trailY+0.046);

const streets = [];
const streetLayout = streetJunctions(level);
for (const piece of streetLayout.pieces.filter(({strip}) => roads.includes(strip))) {
  for (const run of local(piece.points,40)) streets.push(drape(stripMesh(run,piece.width,streetY+0.010)));
}
for (const joint of [...streetLayout.junctions, ...streetLayout.joints]) {
  const center = [joint.x,joint.z];
  const {s,d} = projectOnLine(trail.points,...center);
  if (s < start-4 || s > start+end+11 || d > 35) continue;
  if (!roads.some((way) => way.points.some(([x,z]) => Math.hypot(x-joint.x,z-joint.z)<0.021))) continue;
  const ring = joint.ring ?? Array.from({length:16},(_,i)=>[
    joint.x + joint.r*Math.cos(i*Math.PI/8), joint.z + joint.r*Math.sin(i*Math.PI/8),
  ]);
  streets.push(drape(flatPolygon(ring,[],streetY+0.014)));
}
const sidewalks = [], ramps = [];
const layout = sidewalkLayout(level);
for (const side of walks) {
  const walk = layout.get(side.id);
  for (const piece of walk.pieces) {
    for (const run of local(piecePoints(side.points,piece),47)) {
      sidewalks.push(drape(stripMesh(run,side.width,sidewalkY+0.012,{curb:true,bottom:streetY+0.01})));
    }
  }
  for (const ramp of walk.ramps) {
    const {s,d} = projectOnLine(trail.points,...ramp.b);
    if (s >= start-6 && s <= start+end+9 && d < 43) ramps.push(drape(rampMesh(ramp,[1,1,1]),0.014));
  }
}

const building = level.buildings.find(({id}) => id === INMAN_CURVE_TOWNHOMES);
const span = buildingSpan(level,building);
const shell = { points:building.outer, base:span.base, foot:span.foot, top:span.top };
const inside = building.outer.slice(0,10);
const outside = building.outer.slice(10);
const facade = [inside,outside].map((path) => {
  // Local wall-frame normals point away from the building on both faces.
  const distances = cumulative(path);
  const length = distances.at(-1);
  const count = Math.round(length/5.45);
  const entries = [];
  for (let i=0;i<count;i++) {
    const s=(i+0.50)*length/count;
    const [x,z] = pointAt(path,s);
    const [ax,az] = pointAt(path,s-0.23);
    const [bx,bz] = pointAt(path,s+0.23);
    const l=Math.hypot(bx-ax,bz-az);
    const dx=(bx-ax)/l,dz=(bz-az)/l;
    const step = ground([x-dz*1.24,z+dx*1.24])[1];
    entries.push({point:[x,z],direction:[dx,dz],ground:step,width:length/count});
  }
  return {path, entries};
});
const courtWalkPath = ribbonEdges(inside,0,3.25).left;
const courtWalk = drape(stripMesh(courtWalkPath,1.55,0.055));
const courtLeads = facade[0].entries.map(({point:[x,z],direction:[dx,dz]}) =>
  drape(stripMesh([[x-dz*1.15,z+dx*1.15],[x-dz*3.25,z+dx*3.25]],0.99,0.058)));

const shoulder = [], verge = [], grass = [], shrubs = [], fence = [];
const paving = [...roads, ...walks];
const isOpen = (p, clearance) => paving.every((strip) => projectOnLine(strip.points, ...p).d >= strip.width / 2 + clearance);
for (const side of [-1,1]) {
  const nearEdge = (s) => half + 0.37 + 0.17 * Math.sin(s*0.26)**2;
  const width = (s) => nearEdge(s) + (side>0 ? 12.1 : 4.7) * Math.sin(Math.PI*(s-2.9)/(end-2.8))**0.53;
  shoulder.push(ribbon(Math.max(first,0.2),end-0.25,()=>side*half,(s)=>side*nearEdge(s),0.054));
  const bank = ribbon(3,end,(s)=>side*(nearEdge(s)-0.026),(s)=>side*width(s),0.026);
  bank.opacity=[];
  for (let i=0;i<bank.positions.length;i+=3) {
    const {s,d}=projectOnLine(trail.points,bank.positions[i],bank.positions[i+2]);
    const m=Math.max(3,Math.min(end,s-start));
    const pavedEdge = Math.min(...paving.map((strip) => projectOnLine(strip.points, bank.positions[i], bank.positions[i + 2]).d - strip.width / 2));
    bank.opacity.push(Math.max(0,Math.min(1,(m-3)/2.5,(end-m)/5.5,(width(m)-d)/2.0,pavedEdge+0.05)));
  }
  verge.push(bank);
  for(let s=3.5;s<end-0.5;s+=0.61) {
    for(const offset of [0.38,1.11,1.79,2.7,3.78,5.25,7.0,8.7,10.5]) {
      const drift = Math.sin(s*1.63+offset*4.57+side);
      const d=nearEdge(s)+offset+0.24*drift;
      const p=along(s,side*d);
      if(drift < -0.37 || d > width(s)-0.2 || !isOpen(p,0.49)) continue;
      grass.push([...ground(p,0.033),0.52+0.07*offset+0.17*drift]);
      if(offset>2.2 && Math.cos(s*0.65+offset*3.72+side)>0.88) shrubs.push([...ground(p),0.73+0.24*drift]);
    }
  }
}
// The narrow street-side verge stays open where street and trail draw together.
for (const [a,b,n] of [[31.8,64,-2.92],[7.8,56.7,3.40]]) {
  const count = Math.ceil((b-a)/2.52);
  let run=[];
  for(let i=0;i<=count;i++) {
    const p=along(a+(b-a)*i/count,n);
    if(isOpen(p,0.47)) run.push(ground(p,0.01));
    else {
      if(run.length>1) fence.push(run);
      run=[];
    }
  }
  if(run.length>1) fence.push(run);
}
const existingTrees = inmanWayTreeFilter(trail,previousStart);
const props = levelProps(level).filter(inmanCurvePropFilter(trail,start)).filter((p)=>!existingTrees(p));
const trees = props.filter(({kind})=>isTreeKind(kind)).map((p)=>{
  const [,kind,index] = treeKindFor(p).split(":");
  const template = treeTemplate(kind,Number(index),0,"summer",{cards:true});
  let height=0;
  for(let i=1;i<template.positions.length;i+=3) height=Math.max(height,template.positions[i]);
  const species = ["pine","myrtle","dogwood"].includes(p.species) ? p.species : "oak";
  const model = species==="pine"?10:species==="oak"?7.6:5.9;
  return {...p,species,scale:0.965*height*(p.scale??1)/model,along:station([p.x,p.z])-start};
});
const furniture = props.filter(({kind})=>kind==="bench" || kind==="bin");
console.log(JSON.stringify({seams,sawcut,slabs,streets,sidewalks,ramps,shell,facade,courtWalk,courtLeads,shoulder,verge,grass,shrubs,fence,trees,furniture,
  checks:{trailWidth:trail.width, roads:roads.map(({id,name,width})=>({id,name,width})), sidewalks:walks.map(({id,width})=>({id,width})),
    frontage:building.id, height:building.height, junctionMeters:station(INMAN_JUNCTION)-start,
    proportions:{courtFootway:1.55,fenceTopRail:1.07,doorLeaf:2.10,benchSeat:0.475,benchWidth:1.80,binRim:1.0},
  },
}));
