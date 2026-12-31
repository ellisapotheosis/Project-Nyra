"""Rebuild the standalone, model-ready Nyra environment with Blender 4.3+.
No character mesh, third-party assets, or external data are included."""
import bpy, math, os, struct, json
from mathutils import Vector
from pathlib import Path

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps=24
scene.frame_start=1
scene.frame_end=769
scene.unit_settings.system='METRIC'
scene.unit_settings.scale_length=1.0

def collection(name):
    c=bpy.data.collections.new(name);scene.collection.children.link(c);return c
C=collection("01 | Obsidian Stage")
P=collection("02 | Signal Aperture")
D=collection("03 | Data Orbs")
R=collection("04 | Review and Consent")
A=collection("05 | Camera and Light")
N=collection("06 | Character Integration EMPTY")

def move(o,c):
    for old in list(o.users_collection):old.objects.unlink(o)
    c.objects.link(o)
    return o

def material(name,col,metal=0,rough=0.5,em=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF")
    p.inputs['Base Color'].default_value=(*col,1)
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    p.inputs['Emission Color'].default_value=(*col,1)
    p.inputs['Emission Strength'].default_value=em
    m.diffuse_color=(*col,1)
    return m

dark=material("Obsidian | matte ceramic",(.016,.018,.025),.45,.38)
metal=material("Gunmetal | polished chamfer",(.028,.035,.055),.75,.3)
base=material("Floor | charcoal basalt",(.009,.013,.023),.2,.54)
violet=material("Violet | emissive inlay",(.29,.025,.82),.2,.28,2.4)
violet_dim=material("Violet | geometry line",(.17,.022,.48),.25,.4,.9)
cyan=material("Cyan | signal light",(.014,.7,.95),.15,.25,2.7)
cyan_dim=material("Cyan | thin etched line",(.015,.26,.33),.35,.35,.85)
panel=material("Review panel | carbon glass",(.022,.046,.072),.5,.2)
white=material("Ivory | subdued key light",(.6,.75,.88),.05,.4,.5)

def finish(o,name,mat,col,smooth=False):
    o.name=name;move(o,col)
    if mat:o.data.materials.append(mat)
    if smooth:
        for p in o.data.polygons:p.use_smooth=True
    return o

def bevel(o,width,segments=2):
    m=o.modifiers.new("Machined bevel","BEVEL");m.width=width;m.segments=segments
    m=o.modifiers.new("Weighted normals","WEIGHTED_NORMAL")

def cyl(name,radius,depth,loc,mat,col=C,verts=96):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=radius,depth=depth,location=loc)
    return finish(bpy.context.object,name,mat,col)

def box(name,loc,scale,mat,col=C,bev=.025):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    o=finish(bpy.context.object,name,mat,col);o.dimensions=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bev:bevel(o,bev)
    return o

def sphere(name,loc,r,mat,col,segments=20,rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,radius=r,location=loc)
    return finish(bpy.context.object,name,mat,col,True)

def ring(name,loc,r,minor,mat,col,vertical=False,segments=96):
    bpy.ops.mesh.primitive_torus_add(major_segments=segments,minor_segments=8,location=loc,major_radius=r,minor_radius=minor)
    o=finish(bpy.context.object,name,mat,col,True)
    if vertical:o.rotation_euler[0]=math.pi/2
    return o

def line(name,pts,r,mat,col,closed=False):
    # A thin polygonal tube. Curves exported automatically as meshes by glTF
    curve=bpy.data.curves.new(name,"CURVE");curve.dimensions='3D';curve.resolution_u=1
    curve.bevel_depth=r;curve.bevel_resolution=1
    spl=curve.splines.new("POLY");spl.points.add(len(pts)-1)
    for p,co in zip(spl.points,pts):p.co=(*co,1)
    spl.use_cyclic_u=closed
    o=bpy.data.objects.new(name,curve);col.objects.link(o);curve.materials.append(mat)
    return o

def empty(name,loc,col):
    o=bpy.data.objects.new(name,None);col.objects.link(o);o.location=loc
    o.empty_display_type="PLAIN_AXES";o.empty_display_size=.3
    return o

def frame(seconds):return 1+round(seconds*24)

def animate_loc(obj,keys):
    for t,x in keys:
        obj.location=x;obj.keyframe_insert("location",frame=frame(t))

def animate_scale(obj,keys):
    for t,s in keys:
        obj.scale=(s,s,s) if isinstance(s,(int,float)) else s
        obj.keyframe_insert("scale",frame=frame(t))

# Stage: distinct levels, negative-space surface, sparse geometric seams.
o=cyl("Stage | main plinth",2.55,.25,(0,0,-.32),dark);bevel(o,.07,3)
o=cyl("Stage | top disc",2.28,.12,(0,0,-.105),metal);bevel(o,.035)
o=cyl("Stage | landing deck",1.74,.045,(0,0,-.023),dark);bevel(o,.012)
ring("Stage | outer rim", (0,0,-.167),2.37,.014,violet_dim,C)
ring("Stage | landing boundary", (0,0,.02),1.745,.009,violet,C)
ring("Stage | data lane", (0,0,-.036),2.095,.008,cyan_dim,C)
for i in range(12):
    a=2*math.pi*i/12
    o=box("Stage | radial slot %02d"%i,(2.19*math.cos(a),2.19*math.sin(a),.005),(.105,.018,.015),violet_dim,C,.004)
    o.rotation_euler[2]=a
floor=cyl("Foundation | outer grounding plane",6.6,.08,(0,0,-.50),base,verts=120)
bevel(floor,.015,1)
for i in range(4):
    for j in [-1,1]:
        a=(i+.28)*math.pi/2
        r0=2.75;r1=5.80
        a+=j*.043
        line("Floor | circuit path",[(r0*math.cos(a),r0*math.sin(a),-.454),(r1*math.cos(a),r1*math.sin(a),-.454)],.005,violet_dim,C)

# Asymmetric signal aperture: open angular rails and branching transmission traces.
# No ceremonial motif, concentric rosette, radial symbol, or fixed religious pattern.
portal=empty("PORTAL_ROOT",(0,1.44,1.84),P)
for i,(w,h,dx,dz) in enumerate([(1.58,1.23,-.06,.08),(1.37,1.03,.14,-.08)]):
    pts=[(-w,0,-h+.23),(-w,0,h-.25),(-w+.38,0,h),(.37,0,h)]
    pts=[(x+dx,y+.065*i,z+dz) for x,y,z in pts]
    o=line("Aperture | upper-left machine rail %02d"%i,pts,.018 if i==0 else .008,metal if i==0 else violet_dim,P);o.parent=portal
    pts=[(w,0,h-.18),(w,0,-h+.21),(w-.30,0,-h),(-.44,0,-h)]
    pts=[(x+dx,y+.065*i,z+dz) for x,y,z in pts]
    o=line("Aperture | lower-right machine rail %02d"%i,pts,.020 if i==0 else .009,metal if i==0 else cyan_dim,P);o.parent=portal
geo=empty("SIGNAL_FLOW_FIELD",(0,-.013,0),P);geo.parent=portal
# Rectilinear recurrence: asymmetrical lanes split into smaller directional edges.
# Keep the middle mostly empty for the eventual approved rig, and cap depth.
def trace(x,z,side,length,depth,lane):
    end=(x+side*length,0,z+.13*length*(1 if lane%2 else -1))
    bend=(x+side*length*.57,0,z)
    o=line("Flow | trace %d depth %d"%(lane,depth),[(x,0,z),bend,end],.0045 if depth>0 else .003,cyan_dim if lane%3==0 else violet_dim,P);o.parent=geo
    if depth==0:return
    for scale,shift in [(0.59,.18),(0.44,-.24)]:
        trace(end[0],end[2]+shift*length,side,length*scale,depth-1,lane)
for i,z in enumerate([-.78,-.38,.13,.57,.89]):
    side=1 if i%2 else -1
    trace(-side*1.35,z,side,.40,2,i)
for i in range(8):
    x=-1.22+i*.34;z=-1.0+.09*math.sin(i*1.7)
    o=line("Flow | lower timing slot %02d"%i,[(x,0,z),(x+.13,0,z+.04)],.0055,white if i%3==0 else violet_dim,P);o.parent=portal
animate_scale(geo,[(0,.82),(4,1),(11,1.02),(18,.93),(26,1.04),(32,1)])
animate_scale(portal,[(0,.68),(4,1),(9,1),(21,1.04),(28,1),(32,1)])

# Empty + reference scale metadata. No stand-in body or copyrighted model.
anchor=empty("NYRA_CHARACTER_ROOT",(0,0,0),N);anchor.empty_display_type='ARROWS';anchor.empty_display_size=.6
anchor["height_meters"]=1.73
anchor["asset_status"]="Empty integration point. Import and parent approved rigged Nyra GLB or Blender armature here."
anchor["facing_blender"]="-Y (glTF +Z)"
anchor["ground_plane_m"]=0.0

# Individual data nodes: faceted light core plus open angular cage.
for i in range(3):
    root=empty("DATA_ORB_%02d_ROOT"%(i+1),(0,0,0),D)
    core=sphere("Data %d | luminous core"%(i+1),(0,0,0),.077,cyan,D,12,7);core.parent=root
    q=.131
    for k,pts in enumerate([[(-q,0,-q),(-q,0,q),(0,0,q)],[(q,0,q),(q,0,-q),(0,0,-q)],[(-q,-q,0),(q,-q,0),(q,0,0)],[(q,q,0),(-q,q,0),(-q,0,0)]]):
        o=line("Data %d | open cage %d"%(i+1,k),pts,.009,cyan if k%2==0 else violet_dim,D);o.parent=root
    dx=[-.9,.05,.92][i]
    animate_loc(root,[(0,(dx*1.4,1.3,1.5+i*.20)),(5,(dx,-.65,1.20+i*.13)),(10,(dx*1.35,-.28,1.45+i*.14)),(17,(dx,1.05,1.28+i*.25)),(24,(dx*.7,-.4,1.75-i*.12)),(32,(dx*1.6,1.2,.75+i*.24))])
    animate_scale(root,[(0,.01),(4,.01),(6,1),(18,1),(24,.7),(32,.6)])
# Review shield as restrained standalone panel, not a fake user screen. Faceted perimeter.
review=empty("REVIEW_PANEL_ROOT",(1.15,-.45,1.10),R)
shield_outline=[(-.42,0,.40),(.42,0,.40),(.42,0,-.01),(.26,0,-.31),(0,0,-.49),(-.26,0,-.31),(-.42,0,-.01)]
verts=shield_outline
mesh=bpy.data.meshes.new("Review panel | shield face");mesh.from_pydata(verts,[],[list(range(len(verts)))]);mesh.update()
o=bpy.data.objects.new("Review panel | carbon shield",mesh);R.objects.link(o);o.data.materials.append(panel);o.parent=review
o=line("Review panel | cyan perimeter",[(x,-.012,z) for x,y,z in shield_outline],.011,cyan,R,True);o.parent=review
o=line("Review panel | review checkmark",[(-.17,-.022,.035),(-.055,-.022,-.085),(.18,-.022,.15)],.019,cyan,R);o.parent=review
for j in range(3):
    o=line("Review panel | state line %d"%j,[(-.24,-.02,-.19-j*.043),(.12+.05*j,-.02,-.19-j*.043)],.004,cyan_dim,R);o.parent=review
review.rotation_euler[2]=.14
animate_loc(review,[(0,(1.46,.1,1.24)),(17,(1.46,.1,1.24)),(21,(1.22,-.40,1.32)),(26,(1.22,-.40,1.32)),(32,(1.7,.40,1.1))])
animate_scale(review,[(0,.001),(18,.001),(20,.55),(22,1),(26,1),(30,.001),(32,.001)])

# Camera choreography: authored native timeline; user may replace camera based on
# exact framing after character import. No root-character transform animation.
bpy.ops.object.camera_add()
cam=bpy.context.object;cam.name="CINEMATIC_CAMERA";move(cam,A);scene.camera=cam
cam.data.lens=36;cam.data.clip_start=.05;cam.data.clip_end=100
cam.rotation_mode='QUATERNION'
camera_keys=[(0,(.25,-3.85,1.5),(0,0,1.55)),(5,(.30,-5.3,1.9),(0,.25,1.32)),(11,(-2.25,-5.85,2.35),(0,.28,1.45)),(18,(1.7,-5.5,2.1),(0,.55,1.48)),(25,(-1.15,-5.5,1.99),(.30,.10,1.35)),(32,(.4,-7.8,3.05),(0,.28,1.48))]
previous_q=None
for t,loc,target in camera_keys:
    cam.location=loc;q=(Vector(target)-cam.location).to_track_quat('-Z','Y')
    if previous_q is not None and q.dot(previous_q)<0:q.negate()
    cam.rotation_quaternion=q;previous_q=q.copy()
    cam.keyframe_insert('location',frame=frame(t));cam.keyframe_insert('rotation_quaternion',frame=frame(t))
for t,name in [(0,"01 | Awakening"),(5,"02 | Capture"),(11,"03 | Orchestrate"),(18,"04 | Govern"),(26,"05 | Command"),(32,"END | 32 seconds")]:
    scene.timeline_markers.new(name,frame=frame(t))

def area(name,loc,color,power,size,target=(0,0,1.2)):
    bpy.ops.object.light_add(type='AREA',location=loc)
    o=bpy.context.object;o.name=name;move(o,A);o.data.energy=power;o.data.color=color;o.data.shape='DISK';o.data.size=size
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
    return o
area("Key | cool neutral softbox",(0,-4.2,4.5),(.68,.78,.95),570,4)
area("Rim | violet backlight",(3,2.5,3.2),(.45,.07,1),750,3)
area("Accent | cyan left",(-3,-.5,2.5),(.08,.75,1),240,2.0)
area("Overhead | silver softbox",(0,.5,5),(.55,.62,1),380,3)
world=bpy.data.worlds.new("Command deck atmosphere");scene.world=world;world.use_nodes=True
world.node_tree.nodes["Background"].inputs[0].default_value=(.015,.018,.035,1)
world.node_tree.nodes["Background"].inputs[1].default_value=.30
scene.render.engine='BLENDER_EEVEE_NEXT'
scene.view_settings.view_transform='AgX'
scene.render.resolution_x=960;scene.render.resolution_y=640;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
# Convert curves to meshes for portable glTF and consolidate portal object count
# by material and parent where practical. Shared roots remain animated.
bpy.ops.object.select_all(action='DESELECT')
for o in list(scene.objects):
    if o.type=='CURVE':
        o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.convert(target='MESH');o.select_set(False)

def join_children(parent, name, mat):
    items=[o for o in list(parent.children) if o.type=='MESH' and not o.animation_data and o.data.materials and o.data.materials[0]==mat]
    if len(items)<2:return
    bpy.ops.object.select_all(action='DESELECT')
    for o in items:o.select_set(True)
    bpy.context.view_layer.objects.active=items[0];bpy.ops.object.join();items[0].name=name
join_children(geo,"Flow | unified violet lanes",violet_dim)
join_children(geo,"Flow | unified cyan lanes",cyan_dim)
join_children(portal,"Portal | unified marker inlays",violet_dim)
# Consolidate stationary stage features by material, reducing draw calls.
for mat in (violet_dim,cyan_dim):
    items=[o for o in C.objects if o.type=='MESH' and o.data.materials and o.data.materials[0]==mat and not o.modifiers]
    if len(items)>1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in items:o.select_set(True)
        bpy.context.view_layer.objects.active=items[0];bpy.ops.object.join()
        items[0].name="Stage | combined "+mat.name
for obj in [o for o in D.objects if o.type=='EMPTY']:
    if obj.type=='EMPTY':
        join_children(obj,obj.name+" | merged cyan geometry",cyan)
# Use the chapter 3 frame as default scene state so viewport preview shows the kit.
scene.frame_set(frame(14))
scene["duration_seconds"]=32.0
scene["chapter_times_seconds"]="0,5,11,18,26,32"
scene["source_license"]="Original procedural geometry and materials; no downloaded assets."
scene["character_note"]="No avatar is included. Add the current approved realistic silver-lavender Nyra variant."
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"Nyra-Command-Deck.blend"))
scene.frame_set(1)
# Export lights intentionally off: Blender AREA lights are not supported by
# KHR_lights_punctual; consumers should set their own low-cost lighting.
bpy.ops.export_scene.gltf(filepath=str(OUT/"nyra-command-deck.glb"),export_format='GLB',export_cameras=True,export_animations=True,export_animation_mode='SCENE',export_frame_range=True,export_apply=True,export_extras=True,export_lights=False,export_nla_strips_merged_animation_name="Nyra_CommandDeck_32s")
# Blender 4.3 emits SCENE animation as one clip per animated node. Merge
# those reversible channels into one 0..32-second authored web clip without
# modifying the Blender master. All buffer references remain unchanged.
def merge_clips(path):
    raw=path.read_bytes()
    magic,ver,declared=struct.unpack_from("<4sII",raw)
    assert (magic,ver,declared)==(b"glTF",2,len(raw))
    json_len,kind=struct.unpack_from("<I4s",raw,12);assert kind==b"JSON"
    data=json.loads(raw[20:20+json_len]);off=20+json_len
    bin_len,kind=struct.unpack_from("<I4s",raw,off);assert kind==b"BIN\0"
    blob=bytearray(raw[off+8:off+8+bin_len])
    samplers=[];channels=[];inputs=set()
    for old in data["animations"]:
        offset=len(samplers);samplers.extend(old["samplers"])
        inputs.update(s["input"] for s in old["samplers"])
        channels.extend({**c,"sampler":c["sampler"]+offset} for c in old["channels"])
    # Time accessors are floating-point scalar timestamps. Normalize the
    # exporter frame 1 offset to zero for strict scroll-time mapping.
    origin=min(data["accessors"][i]["min"][0] for i in inputs)
    for i in inputs:
        ac=data["accessors"][i];v=data["bufferViews"][ac["bufferView"]]
        assert ac["type"]=="SCALAR" and ac["componentType"]==5126
        start=v.get("byteOffset",0)+ac.get("byteOffset",0)
        stride=v.get("byteStride",4)
        for j in range(ac["count"]):
            index=start+stride*j
            x=struct.unpack_from("<f",blob,index)[0]-origin
            struct.pack_into("<f",blob,index,max(0.0,x))
        ac["min"]=[ac["min"][0]-origin];ac["max"]=[ac["max"][0]-origin]
    data["animations"]=[{"name":"NYRA_COMMAND_DECK_32S","channels":channels,"samplers":samplers,
        "extras":{"chapter_times_seconds":[0,5,11,18,26,32],"duration_seconds":32}}]
    payload=json.dumps(data,separators=(",",":")).encode("utf8")
    payload+=b" "*((-len(payload))%4)
    blob+=b"\x00"*((-len(blob))%4)
    path.write_bytes(struct.pack("<4sII",b"glTF",2,12+8+len(payload)+8+len(blob))
        +struct.pack("<I4s",len(payload),b"JSON")+payload
        +struct.pack("<I4s",len(blob),b"BIN\0")+blob)
merge_clips(OUT/"nyra-command-deck.glb")
# Optional authored still, no character stand-in: render chapter 4 if requested.
if os.getenv("NYRA_PREVIEW")=="1":
    scene.frame_set(frame(23));scene.render.engine="CYCLES";scene.cycles.device="CPU";scene.cycles.samples=32;scene.cycles.use_denoising=False;scene.cycles.max_bounces=4;scene.render.resolution_x=600;scene.render.resolution_y=400;scene.render.resolution_percentage=100
    scene.render.filepath=str(OUT/"command-deck-preview.png")
    bpy.ops.render.render(write_still=True)

