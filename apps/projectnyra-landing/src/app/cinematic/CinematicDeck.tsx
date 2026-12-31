"use client";

import {useEffect,useRef} from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { assetContract,validCharacterAsset } from "./asset-contract.mjs";
import {applyCinematicView} from "./camera-view.mjs";
import {buildFractal,signalPosition,signals} from "./signal-world.mjs";
import styles from "./cinematic.module.css";

type DeckStatus="loading"|"environment"|"character"|"unavailable";

function disposeTree(root:THREE.Object3D){
  const geometries=new Set<THREE.BufferGeometry>();
  const materials=new Set<THREE.Material>();
  const textures=new Set<THREE.Texture>();
  root.traverse(node=>{
    if (!(node instanceof THREE.Mesh)) return;
    geometries.add(node.geometry);
    const list=Array.isArray(node.material)?node.material:[node.material];
    list.forEach(material=>{
      materials.add(material);
      for(const value of Object.values(material)) if(value instanceof THREE.Texture) textures.add(value);
    });
    if(node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
  });
  textures.forEach(texture=>texture.dispose());
  materials.forEach(material=>material.dispose());
  geometries.forEach(geometry=>geometry.dispose());
}

function prepareClip(root:THREE.Object3D,clips:THREE.AnimationClip[],name:string){
  const clip=clips.find(c=>c.name===name);
  if(!clip||Math.abs(clip.duration-assetContract.seconds)>.1) throw new Error("Unexpected cinematic clip");
  const mixer=new THREE.AnimationMixer(root);
  const action=mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce,1);
  action.clampWhenFinished=true;
  action.play();
  return {seek(seconds:number){action.reset().play();mixer.setTime(seconds);},dispose(){mixer.stopAllAction();mixer.uncacheRoot(root);}};
}

export default function CinematicDeck({seconds,pointer,selected,onStatus}:{seconds:number;pointer:[number,number];selected:string;onStatus:(status:DeckStatus)=>void}){
  const element=useRef<HTMLDivElement>(null);
  const draw=useRef<null|(()=>void)>(null);
  const time=useRef(seconds);
  const pointerRef=useRef(pointer);
  const chosen=useRef(selected);
  useEffect(()=>{time.current=seconds;pointerRef.current=pointer;chosen.current=selected;draw.current?.();},[seconds,pointer,selected]);

  useEffect(()=>{
    const host=element.current;
    if(!host)return;
    let stopped=false;
    let renderer:THREE.WebGLRenderer|undefined;
    let scene:THREE.Scene|undefined;
    let deck:THREE.Object3D|undefined;
    let rig:THREE.Object3D|undefined;
    let deckClip:ReturnType<typeof prepareClip>|undefined;
    let rigClip:ReturnType<typeof prepareClip>|undefined;
    let observer:ResizeObserver|undefined;
    let fractal:THREE.Group|undefined;
    let renderWidth=0,renderHeight=0;
    let rendered=false;
    const fail=()=>{
      if(!stopped){draw.current=null;onStatus("unavailable");}
    };
    const lost=(event:Event)=>{event.preventDefault();fail();};
    const start=async()=>{
      try{
        onStatus("loading");
        renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:"low-power"});
        renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
        renderer.outputColorSpace=THREE.SRGBColorSpace;
        renderer.toneMapping=THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure=1.15;
        renderer.domElement.style.width="100%";
        renderer.domElement.style.height="100%";
        renderer.domElement.addEventListener("webglcontextlost",lost);
        host.appendChild(renderer.domElement);
        scene=new THREE.Scene();
        scene.background=new THREE.Color("#080710");
        scene.add(new THREE.HemisphereLight("#c6cbff","#21132d",2.0));
        const key=new THREE.DirectionalLight("#e9deff",3);
        key.position.set(2,4,4);scene.add(key);
        const fill=new THREE.DirectionalLight("#58d8ed",1.6);
        fill.position.set(-3,2,-3);scene.add(fill);
        const loader=new GLTFLoader();
        const asset=await loader.loadAsync(assetContract.environment.url);
        if(stopped){disposeTree(asset.scene);return;}
        deck=asset.scene;
        scene.add(deck);
        const anchor=deck.getObjectByName(assetContract.environment.anchor);
        const camera=deck.getObjectByName(assetContract.environment.camera);
        if(!(camera instanceof THREE.PerspectiveCamera)||!anchor)throw new Error("Missing cinematic camera or root");
        deckClip=prepareClip(deck,asset.animations,assetContract.environment.clip);
        const viewCamera=new THREE.PerspectiveCamera();
        fractal=new THREE.Group();
        scene.add(fractal);
        const network=new THREE.BufferGeometry();
        network.setAttribute("position",new THREE.BufferAttribute(buildFractal(),3));
        const networkMaterial=new THREE.LineBasicMaterial({color:"#9475dc",transparent:true,opacity:.28,depthWrite:false});
        fractal.add(new THREE.LineSegments(network,networkMaterial));
        const orbGeometry=new THREE.IcosahedronGeometry(.09,1);
        const signalMeshes=signals.map(signal=>{
          const mesh=new THREE.Mesh(orbGeometry,new THREE.MeshBasicMaterial({color:signal.color,wireframe:true}));
          mesh.name=signal.id;fractal!.add(mesh);return mesh;
        });
        // A rig is opt-in only; the current manifest has none.
        const character=assetContract.character as null|{url:string;clip:string};
        if(character&&validCharacterAsset(character)){
          try{
            const loaded=await loader.loadAsync(character.url);
            if(stopped){disposeTree(loaded.scene);return;}
            rig=loaded.scene;
            let skinned=false;
            rig.traverse(object=>{if(object instanceof THREE.SkinnedMesh)skinned=true;});
            if(!skinned)throw new Error("Character must be skinned");
            rigClip=prepareClip(rig,loaded.animations,character.clip);
            anchor.add(rig);
          }catch{
            rigClip?.dispose();rigClip=undefined;
            if(rig){rig.removeFromParent();disposeTree(rig);rig=undefined;}
          }
        }
        if(stopped)return;
        const paint=()=>{
          if(stopped||!renderer||!scene||!deckClip||document.hidden)return;
          const width=host.clientWidth,height=host.clientHeight;
          if(!width||!height)return;
          const seconds=Math.min(assetContract.seconds,Math.max(0,time.current));
          deckClip.seek(seconds);
          rigClip?.seek(seconds);
          applyCinematicView(camera,viewCamera,pointerRef.current);
          signalMeshes.forEach(mesh=>{
            const position=signalPosition(mesh.name,seconds);
            mesh.position.set(...position as [number,number,number]);
            mesh.scale.setScalar(mesh.name===chosen.current?1.95:1);
            mesh.rotation.set(seconds*.13,seconds*.2,0);
          });
          viewCamera.aspect=width/height;
          viewCamera.updateProjectionMatrix();
          scene.updateMatrixWorld(true);
          if(width!==renderWidth||height!==renderHeight){renderer.setSize(width,height,false);renderWidth=width;renderHeight=height;}
          try{
            renderer.render(scene,viewCamera);
            if(!rendered){rendered=true;onStatus(rig?"character":"environment");}
          }catch{fail();}
        };
        draw.current=paint;
        observer=new ResizeObserver(paint);observer.observe(host);
        paint();
      }catch{fail();}
    };
    void start();
    const resume=()=>draw.current?.();
    document.addEventListener("visibilitychange",resume);
    return()=>{
      stopped=true;draw.current=null;
      observer?.disconnect();
      document.removeEventListener("visibilitychange",resume);
      deckClip?.dispose();rigClip?.dispose();
      if(deck)disposeTree(deck);
      if(fractal){
        fractal.traverse(node=>{
          if(node instanceof THREE.LineSegments){node.geometry.dispose();(node.material as THREE.Material).dispose();}
        });
        disposeTree(fractal);
      }
      if(renderer){renderer.domElement.removeEventListener("webglcontextlost",lost);renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();}
    };
  },[onStatus]);
  return <div className={styles.deckLayer} ref={element} aria-hidden="true"/>;
}
