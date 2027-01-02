// raw/*.gltf → game/public/city.glb: лише те, що потрібне місту, спрощене. Кожна річ — вузол із простим іменем.
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { mergeDocuments, unpartition, dedup, prune, weld, simplify, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer'; import sharp from 'sharp'; import fs from 'node:fs'; import path from 'node:path';
const R=path.resolve(import.meta.dirname,'..'); await Promise.all([MeshoptSimplifier.ready,MeshoptEncoder.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
const F='modular_urban_apartments_facade', L={
 [F]:{size:1024,err:.0012,n:{win1:['window_centered_small_01'],win2:['window_centered_small_02'],door:['door_centered_small_01'],crown:['crown_standard_standard_01']}},
 covered_car:{size:1024,err:.012,n:{car:['~','~_wheel_01','~_wheel_02','~_wheel_03','~_wheel_04']}},
 metal_trash_can:{size:512,err:.018,n:{can:['~','~_handle_left','~_handle_right'],canr:['~_rust','~_rust_handle_left','~_rust_handle_right']}},
 fire_hydrant:{size:512,err:.03,n:{hydrant:['~_aged','~_cap_01_aged','~_cap_02_aged','~_cap_03_aged']}},
 street_lamp_01:{size:512,err:.006,n:{lamp:['~']}}, Barrel_01:{size:512,err:.012,n:{barrel:['~']}}, trashbag:{size:512,err:.02,n:{bag:['~']}},
 exterior_aircon_unit:{size:512,err:.02,n:{ac:['~'],acr:['~_rusted']}},
 modular_street_seating:{size:512,err:.02,n:{bench:['legs_single','legs_double','seat','crossbar']}},
};
let out;for(const [n,{size,err,n:want}] of Object.entries(L)){const d=await io.read(`${R}/raw/${n}/${n}.gltf`),s=d.getRoot().listScenes()[0],kids=new Map(s.listChildren().map(c=>[c.getName().replace(n,'~'),c]));
 const g=[];for(const [k,list] of Object.entries(want)){const p=d.createNode(k);for(const q of list){const c=kids.get(q);if(!c)throw Error(n+' '+q+' немає; є: '+[...kids.keys()].join());p.addChild(c)}g.push(p)}
 for(const c of s.listChildren())c.dispose();for(const p of g)s.addChild(p);s.setName(n);
 await d.transform(prune(),weld(),simplify({simplifier:MeshoptSimplifier,ratio:0,error:err}),textureCompress({encoder:sharp,targetFormat:'webp',quality:80,resize:[size,size]}));
 for(const p of g){let t=0;p.traverse(q=>q.getMesh()?.listPrimitives().forEach(r=>t+=r.getIndices().getCount()/3));console.log(p.getName(),t)}
 if(!out)out=d;else mergeDocuments(out,d)}
const [m,...rest]=out.getRoot().listScenes();for(const s of rest){for(const c of s.listChildren())m.addChild(c);s.dispose()}
await out.transform(unpartition(),dedup(),prune({keepAttributes:false}),meshopt({encoder:MeshoptEncoder,level:'medium'}));
const o=`${R}/game/public/city.glb`;await io.write(o,out);console.log((fs.statSync(o).size/1e6).toFixed(1)+' MB');
// фактури землі й стін 1024
fs.mkdirSync(`${R}/game/public/t`,{recursive:true});for(const n of ['asphalt_02','concrete_floor_worn_001','red_brick_03'])for(const k of ['diff','nor','arm'])await sharp(`${R}/public/t/hi/${n}_${k}.webp`).resize(1024,1024).webp({quality:k==='nor'?84:76}).toFile(`${R}/game/public/t/${n}_${k}.webp`);
const tx=fs.readdirSync(`${R}/raw/${F}/textures`).filter(f=>/plaster/.test(f));console.log(tx.join(' '));for(const [k,re] of [['diff',/diff/],['nor',/nor_gl/],['arm',/arm|rough/]]){const f=tx.find(q=>re.test(q));if(f)await sharp(`${R}/raw/${F}/textures/${f}`).resize(1024,1024).webp({quality:k==='nor'?84:76}).toFile(`${R}/game/public/t/plaster_${k}.webp`)}
console.log(fs.readdirSync(`${R}/game/public/t`).map(f=>f+' '+(fs.statSync(`${R}/game/public/t/${f}`).size/1024|0)+'KB').join('\n'));
