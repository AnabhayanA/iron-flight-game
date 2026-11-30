import bpy
from bpy.props import EnumProperty, StringProperty

TRACK='CINEMATIC | Body sequence'
VFX='CINEMATIC | Suit systems'
DEFAULTS={'Power':1.,'Reactor':.045,'Eyes':.035,'Palm L':0.,'Palm R':0.,'Boot L':0.,
          'Boot R':0.,'Boost':0.,'Beam':0.,'Pulse L':0.,'Pulse R':0.,'Stabilizers':0.,
          'Forearm':0.,'Shoulder':0.,'Helmet':0.,'Launch':0.}
def components():
    return (bpy.data.objects['Mark III rig'].animation_data,
            bpy.data.objects['Iron Flight | Suit Controller'])

def set_values(controller,values):
    for key,value in values.items():
        if abs(controller[key]-value)>1e-5:
            controller[key]=value
            controller.update_tag()

def respond(scene):
    rig,controller=components()
    if controller.animation_data.action or scene.get('Suit mode')!='Automatic':
        return
    action=rig.action
    vals=DEFAULTS.copy()
    if not action:return
    f=scene.frame_current
    start,end=action.frame_range
    t=max(0,min(1,(f-start)/max(1,end-start)))
    name=action.name
    if any(k in name for k in ('Flight','Takeoff','Hover','Landing','Bank')):
        power=.55 if 'Hover' in name else .82
        if 'Takeoff' in name:power*=max(0,min(1,(t-.2)*2.4))
        if 'Landing' in name:power*=max(0,1-t*1.25)
        vals.update({'Boot L':power,'Boot R':power*.96,'Boost':power if 'Forward' in name else 0,
                     'Stabilizers':power,'Reactor':.045+.69*power,'Eyes':.035+.72*power})
    if name in {'Armored Stagger and Brace','Forearm Missile Cue','Chest Reactor Attack'} or name.startswith('Repulsor'):
        charge=min(1,t*4,(1-t)*4)
        vals.update({'Reactor':.045+.37*charge,'Eyes':.035+.58*charge})
    if name.startswith('Repulsor'):
        for side,label in [('L','Left'),('R','Right')]:
            if label in name or 'Dual' in name:
                vals['Palm '+side]=max(0,1-abs(t-.57)*4)
                vals['Pulse '+side]=(t-.56)/.14 if .56<t<.70 else 0
    if name=='Chest Reactor Attack':
        vals['Reactor']=.045+.955*max(0,1-abs(f-28)/17)
        vals['Beam']=1 if 28<=f<=32 else 0
    if name=='Forearm Missile Cue':
        vals['Forearm']=max(0,min(1,(f-13)/8,(44-f)/9))
        vals['Launch']=(f-26)/7 if 26<f<33 else 0
    set_values(controller,vals)

class SUIT_OT_command(bpy.types.Operator):
    bl_idname='ironflight.suit'
    bl_label='Suit command'
    key: StringProperty()
    def execute(self,context):
        scene=context.scene
        rig,ctl=components()
        key=self.key
        if key in {'Performance','Balanced','Cinematic'}:
            view=context.space_data
            view.shading.type={'Performance':'SOLID','Balanced':'MATERIAL','Cinematic':'RENDERED'}[key]
            view.shading.color_type='MATERIAL'
            return {'FINISHED'}
        if key=='Demo':
            rig.action=None
            for track in rig.nla_tracks: track.mute=track.name!=TRACK
            ctl.animation_data.action=bpy.data.actions[VFX]
            scene.frame_start,scene.frame_end=1,1530
            scene.frame_set(1)
        elif key.startswith('Clip:') or key=='Reset':
            ctl.animation_data.action=None
            for track in rig.nla_tracks: track.mute=True
            rig.action=bpy.data.actions['Idle' if key=='Reset' else key[5:]]
            scene['Suit mode']='Automatic'
            scene.frame_start,scene.frame_end=map(round,rig.action.frame_range)
            scene.frame_set(scene.frame_start)
            if key=='Reset':
                if context.screen.is_animation_playing:
                    bpy.ops.screen.animation_cancel(restore_frame=False)
                return {'FINISHED'}
        else:
            if ctl.animation_data.action:
                self.report({'INFO'},'Reset the cinematic before manual controls')
                return {'CANCELLED'}
            scene['Suit mode']='Manual'
            set_values(ctl,{key:0. if ctl[key]>.5 else 1.})
            return {'FINISHED'}
        if not context.screen.is_animation_playing:
            bpy.ops.screen.animation_play()
        return {'FINISHED'}

class SUIT_PT_controls(bpy.types.Panel):
    bl_label='IRON FLIGHT | ACTIVE SUIT'
    bl_space_type='VIEW_3D'
    bl_region_type='UI'
    bl_category='Iron Flight'
    def draw(self,context):
        layout=self.layout
        rig,ctl=components()
        layout.label(text=rig.action.name if rig.action else 'Cinematic sequence')
        layout.label(text=f'Frame {context.scene.frame_current} / {context.scene.frame_end}')
        row=layout.row(align=True)
        for mode in ('Performance','Balanced','Cinematic'):
            row.operator('ironflight.suit',text=mode).key=mode
        row=layout.row()
        row.operator('ironflight.suit',text='Play cinematic',icon='PLAY').key='Demo'
        row.operator('ironflight.suit',text='Reset').key='Reset'
        for label,key in (('Power','Power'),('Helmet','Helmet'),('Reactor charge','Reactor'),
                          ('Shoulder cover','Shoulder'),('Forearm cover','Forearm'),
                          ('Stabilizers','Stabilizers')):
            layout.operator('ironflight.suit',text=label,depress=ctl[key]>.5).key=key
        for label,action in (('Unibeam','Chest Reactor Attack'),('Left repulsor','Repulsor Left'),
                             ('Right repulsor','Repulsor Right'),('Dual repulsors','Repulsor Dual'),
                             ('Forearm firing cue','Forearm Missile Cue'),('Takeoff','Reference - Stabilized Takeoff'),
                             ('Hover / thrusters','Hover Stabilization'),('Flight boost','Forward Flight'),
                             ('Landing','Soft Vertical Landing')):
            layout.operator('ironflight.suit',text=label,icon='PLAY').key='Clip:'+action

if __name__=='__main__':
    bpy.utils.register_class(SUIT_OT_command)
    bpy.utils.register_class(SUIT_PT_controls)
    bpy.app.handlers.frame_change_post.append(respond)
    bpy.context.scene['Suit mode']='Automatic'
    respond(bpy.context.scene)
    for window in bpy.context.window_manager.windows:
        for area in window.screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.show_region_ui=True
                region=next((x for x in area.regions if x.type=='UI'),None)
                if region:
                    try:region.active_panel_category='Iron Flight'
                    except (AttributeError,TypeError):pass



