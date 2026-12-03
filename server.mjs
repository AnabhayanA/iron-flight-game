import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';

const files = {
  '/': ['index.html', 'text/html'],
  '/game.js': ['game.js', 'text/javascript'],
  '/midtown.glb': ['blender/exports/midtown.glb', 'model/gltf-binary'],
  '/midtown-collision.json': ['blender/exports/midtown-collision.json', 'application/json'],
  '/nyc-data': ['blender/exports/NYC-DATA.md', 'text/plain; charset=utf-8'],
  '/static/models/mark3-v004/iron-man-mark3-v004.glb': [
    './app/static/models/mark3-v004/iron-man-mark3-v004.glb', 'model/gltf-binary'
  ],
  '/three/three.module.js': ['node_modules/three/build/three.module.js', 'text/javascript'],
  '/three/three.core.js': ['node_modules/three/build/three.core.js', 'text/javascript'],
  '/three/addons/loaders/GLTFLoader.js': ['node_modules/three/examples/jsm/loaders/GLTFLoader.js', 'text/javascript'],
  '/three/addons/utils/BufferGeometryUtils.js': ['node_modules/three/examples/jsm/utils/BufferGeometryUtils.js', 'text/javascript'],
  '/three/addons/utils/SkeletonUtils.js': ['node_modules/three/examples/jsm/utils/SkeletonUtils.js', 'text/javascript'],
};

createServer((request, response) => {
  const path = request.url.split('?')[0];
  const shared = /^\/static\/js\/iron-man(?:-(?:animation|effects|motion))?\.js$/.test(path);
  const route = (shared || path === "/static/js/armor-finish.js") ? ['./app' + path, 'text/javascript'] : files[path];
  const file = route && new URL(route[0], import.meta.url);
  if (!file || !existsSync(file)) {
    response.writeHead(404).end('File not found');
    return;
  }
  response.writeHead(200, {
    'Content-Type': route[1],
    'Content-Length': statSync(file).size,
  });
  createReadStream(file).pipe(response);
}).listen(Number(process.env.PORT || 3000), '127.0.0.1', function () {
  console.log('Iron Flight running at http://localhost:' + this.address().port);
});
