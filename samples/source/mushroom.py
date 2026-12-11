import math
import sys

import bpy

out = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, rgb):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*rgb, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.7
    return m


def finish(obj, name, mat):
    obj.name = name
    obj.data.materials.append(mat)
    bpy.ops.object.shade_flat()
    return obj


bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=1.6, depth=0.3, location=(0, 0, 0.15))
finish(bpy.context.object, "Ground", material("Grass", (0.24, 0.55, 0.22)))

bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.45, radius2=0.35, depth=1.2, location=(0, 0, 0.9))
finish(bpy.context.object, "Stem", material("Stem", (0.93, 0.86, 0.72)))

bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=6, radius=1.1, location=(0, 0, 1.45))
cap = finish(bpy.context.object, "Cap", material("Cap", (0.82, 0.16, 0.12)))
cap.scale = (1, 1, 0.7)
mesh = cap.data
for v in mesh.vertices:
    if v.co.z < 0:
        v.co.z = 0

spot = material("Spots", (0.97, 0.95, 0.9))
for i in range(6):
    a = i * math.tau / 6 + 0.3
    z = 0.55 if i % 2 else 0.35
    r = math.sqrt(max(0.0, 1 - (z / 0.77) ** 2)) * 1.1
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.17, location=(r * math.cos(a), r * math.sin(a), 1.45 + z))
    finish(bpy.context.object, f"Spot{i}", spot)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
bpy.ops.export_scene.fbx(filepath=out, use_selection=False, apply_unit_scale=True, mesh_smooth_type="FACE", path_mode="STRIP")
print("tris", sum(len(o.data.loop_triangles) or 0 for o in bpy.data.objects if o.type == "MESH"))
