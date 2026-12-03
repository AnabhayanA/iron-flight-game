"""Export the selected Rocketbox FBXs. Run in Blender with the source tree and output directory arguments."""
import sys
from pathlib import Path

import bpy


AVATARS = (
    "Female_Adult_04", "Female_Adult_10", "Business_Female_01",
    "Male_Adult_05", "Male_Adult_09", "Business_Male_03",
)


def export_avatar(source, destination):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(source), use_anim=False)
    textures = source.parent.parent / "Textures"
    for material in bpy.data.materials:
        nodes = material.node_tree.nodes
        shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
        links = material.node_tree.links
        shader.inputs["Metallic"].default_value = 0
        shader.inputs["Roughness"].default_value = 0.75
        for node in list(nodes):
            if node.type != "TEX_IMAGE" or node.image is None:
                continue
            name = Path(node.image.filepath.replace("\\", "/")).name
            path = textures / name
            if not path.is_file():
                nodes.remove(node)
                continue
            image = bpy.data.images.load(str(path), check_existing=True)
            width, height = image.size
            ratio = min(1, 512 / max(width, height))
            if ratio < 1:
                image.scale(round(width * ratio), round(height * ratio))
            image.pack()
            node.image = image
            if not shader.inputs["Base Color"].is_linked:
                links.new(node.outputs["Color"], shader.inputs["Base Color"])
        for channel in ("Roughness", "Metallic", "Normal"):
            for link in list(shader.inputs[channel].links):
                links.remove(link)
    for mesh in [obj for obj in bpy.data.objects if obj.type == "MESH"]:
        bpy.context.view_layer.objects.active = mesh
        modifier = mesh.modifiers.new(name="Crowd simplification", type="DECIMATE")
        modifier.ratio = 0.55
        bpy.ops.object.modifier_move_to_index(modifier=modifier.name, index=0)
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.ops.export_scene.gltf(
        filepath=str(destination), export_format="GLB", export_animations=False,
        export_image_format="AUTO", export_jpeg_quality=84,
    )


source_root, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
for index, avatar in enumerate(AVATARS, start=1):
    export_avatar(next(source_root.rglob(avatar + ".fbx")), output / f"civilian-{index}.glb")
