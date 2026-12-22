from run import *
pl=["home","snowball","snowman","sled","fishing","cocoa","skating","studio","delivery","bakery","rideshop"]
st=list(HUB)
for p in pl:
    st+=[{"eval":f"SD.Town.test.teleport('{p}',9)"},{"wait":1500},{"shot":f"10-town-{p}.jpg"},{"log":"[SD.E.renderer.info.render.calls,SD.E.renderer.info.render.triangles]"}]
for n,x,z,y in [("plaza-n",0,-14,0),("plaza-s",0,24,3.14),("creek",20,38,1.2),("woods",-60,-20,-2)]:
    st+=[{"eval":f"SD.Town.test.place({x},{z},{y})"},{"wait":1500},{"shot":f"10-town-{n}.jpg"}]
run('c',st)
sheet('c1.jpg',['10-town-%s.jpg'%p for p in pl[:8]]); sheet('c2.jpg',['10-town-%s.jpg'%p for p in pl[8:]+["plaza-n","plaza-s","creek","woods"]])
