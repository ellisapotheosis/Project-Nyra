import bpy,math
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parent.parent;s=bpy.context.scene
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(root/'public/visual/ratehunter-scenario-scan.glb'));s.render.fps=24;s.frame_set(144)
def look(o,t):o.rotation_euler=(Vector(t)-o.location).to_track_quat('-Z','Y').to_euler()
for name,e,p,c,sz in [('Soft key',320,(3,-4,3),(.82,.85,1),3),('Iris rim',260,(-3,1,2),(.28,.24,.9),2),('Lilac edge',120,(1.3,-.6,-3),(.69,.55,1),2)]:
 d=bpy.data.lights.new(name,'AREA');d.energy=e;d.color=c;d.size=sz;o=bpy.data.objects.new(name,d);s.collection.objects.link(o);o.location=p;look(o,(0,0,0))
d=bpy.data.cameras.new('camera');d.type='ORTHO';d.ortho_scale=3.65;c=bpy.data.objects.new('camera',d);s.collection.objects.link(c);c.location=(.45,-5,1.0);look(c,(0,0,0));s.camera=c
s.world=bpy.data.worlds.new('Black stage');s.world.use_nodes=True;s.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.007,.005,.015,1);s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.4
s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=28;s.cycles.use_denoising=False;s.render.resolution_x=800;s.render.resolution_y=600;s.render.resolution_percentage=100
s.render.filepath=str(root/'radar-indigo-render.png');bpy.ops.render.render(write_still=True)
