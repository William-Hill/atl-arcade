// Compare procedural templates over a turn. No lighting, clipping, masks or depth rejection.
const {treeTemplates} = await import(process.cwd()+"/src/level/geo/trees.js");
const {gardenTemplates} = await import(process.cwd()+"/src/render/trail-gardens.js");
const templates = {...treeTemplates({cards:6}), ...gardenTemplates("summer")};

function projected(mesh, angle) {
  const {indices,positions:p} = mesh;
  const x = [], y = [];
  for (let i=0;i<p.length;i+=3) {
    x.push(p[i]*Math.cos(angle)+p[i+2]*Math.sin(angle));
    y.push(p[i+1]);
  }
  let area=0;
  for (let i=0;i<indices.length;i+=3) {
    const a=indices[i], b=indices[i+1], c=indices[i+2];
    area+=Math.abs((x[b]-x[a])*(y[c]-y[a])-(x[c]-x[a])*(y[b]-y[a]))/2;
  }
  return {width:Math.max(...x)-Math.min(...x),height:Math.max(...y),area};
}
for (const type of ["tree:", "shrub"]) {
  const rows=[];
  for(const [name,near] of Object.entries(templates)){
    if(!name.startsWith(type)||name.endsWith("_lod1"))continue;
    const far=templates[name+"_lod1"];
    for (let a=0;a<12;a++) {
      const n=projected(near,a*Math.PI/12), f=projected(far,a*Math.PI/12);
      rows.push({nearArea:n.area,farArea:f.area,widthError:Math.abs(f.width/n.width-1),
        heightError:Math.abs(f.height/n.height-1),nearTris:near.indices.length/3,farTris:far.indices.length/3});
    }
  }
  const mean=key=>rows.reduce((sum,r)=>sum+r[key],0)/rows.length;
  console.log(type,Object.fromEntries(Object.keys(rows[0]).map(k=>[k,+mean(k).toFixed(5)])));
}
