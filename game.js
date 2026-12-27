(() => {
  "use strict";

  const root = document.querySelector("#game");
  const overlay = document.querySelector("#overlay");
  const startButton = document.querySelector("#start-button");
  const errorPanel = document.querySelector("#error");
  const canvas = document.createElement("canvas");
  root.appendChild(canvas);
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
  if (!gl) {
    errorPanel.classList.add("visible");
    return;
  }

  const vertexSource = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec3 aColor;
    uniform mat4 uProjection;
    uniform mat4 uView;
    uniform vec3 uCamera;
    uniform vec2 uResolution;
    uniform float uTime;
    varying vec3 vNormal;
    varying vec3 vColor;
    varying float vDistance;
    varying vec3 vWorldPosition;
    varying vec3 vViewPosition;
    void main() {
      vec4 worldPosition = vec4(aPosition, 1.0);
      vec4 viewPosition = uView * worldPosition;
      gl_Position = uProjection * viewPosition;
      vNormal = aNormal;
      vColor = aColor;
      vWorldPosition = aPosition;
      vViewPosition = viewPosition.xyz;
      vDistance = distance(aPosition, uCamera);
    }
  `;
  const fragmentSource = `
    precision mediump float;
    uniform vec3 uLight;
    uniform vec3 uLightColor;
    uniform vec3 uAmbientColor;
    uniform vec3 uFogColor;
    uniform vec2 uResolution;
    uniform float uTime;
    varying vec3 vNormal;
    varying vec3 vColor;
    varying float vDistance;
    varying vec3 vWorldPosition;
    varying vec3 vViewPosition;
    void main() {
      vec3 normal = normalize(vNormal);
      float diffuse = max(dot(normal, normalize(uLight)), 0.0);
      float bounce = max(normal.y, 0.0) * 0.08;
      float surfaceNoise = fract(sin(dot(floor(vWorldPosition.xz * 1.7), vec2(127.1, 311.7))) * 43758.5);
      vec3 albedo = vColor * (0.96 + (surfaceNoise - 0.5) * 0.09);
      vec3 litColor = albedo * (uAmbientColor + uLightColor * diffuse + vec3(bounce));
      vec3 viewDirection = normalize(-vViewPosition);
      float rim = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0);
      litColor += vec3(0.13, 0.09, 0.055) * rim * 0.12;
      float fog = smoothstep(46.0, 124.0, vDistance);
      vec3 haze = uFogColor + vec3(0.014 * sin(uTime * 0.018), 0.008, -0.006);
      vec3 color = mix(litColor, haze, fog);
      vec2 screen = gl_FragCoord.xy / max(uResolution, vec2(1.0)) - 0.5;
      float vignette = 1.0 - 0.17 * smoothstep(0.24, 0.78, length(screen * vec2(1.0, 0.72)));
      float grain = fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      gl_FragColor = vec4(color * vignette + grain * 0.012, 1.0);
    }
  `;

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || "Shader compilation failed.";
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  let program;
  try {
    program = gl.createProgram();
    gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "WebGL program linking failed.");
    }
  } catch (error) {
    console.error(error);
    errorPanel.classList.add("visible");
    return;
  }

  const attributes = {
    position: gl.getAttribLocation(program, "aPosition"),
    normal: gl.getAttribLocation(program, "aNormal"),
    color: gl.getAttribLocation(program, "aColor")
  };
  const uniforms = {
    projection: gl.getUniformLocation(program, "uProjection"),
    view: gl.getUniformLocation(program, "uView"),
    camera: gl.getUniformLocation(program, "uCamera"),
    light: gl.getUniformLocation(program, "uLight"),
    lightColor: gl.getUniformLocation(program, "uLightColor"),
    ambientColor: gl.getUniformLocation(program, "uAmbientColor"),
    fog: gl.getUniformLocation(program, "uFogColor"),
    resolution: gl.getUniformLocation(program, "uResolution"),
    time: gl.getUniformLocation(program, "uTime")
  };
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.clearColor(.36, .37, .34, 1);

  const vec = (x, y, z) => [x, y, z];
  const rgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  const staticData = [];
  const dynamicData = [];
  const obstacles = [];
  const buildings = [];
  const rand = (() => {
    let seed = 73129;
    return () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
  })();

  function addBox(data, x, y, z, width, height, depth, color, yaw = 0, tilt = 0) {
    const [red, green, blue] = Array.isArray(color) ? color : rgb(color);
    const half = [width / 2, height / 2, depth / 2];
    const faces = [
      [[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1],[0,0,1]],
      [[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1],[0,0,-1]],
      [[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1],[-1,0,0]],
      [[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1],[1,0,0]],
      [[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1],[0,1,0]],
      [[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1],[0,-1,0]]
    ];
    const transform = (point, normal = false) => {
      let px = point[0], py = point[1], pz = point[2];
      const ct = Math.cos(tilt), st = Math.sin(tilt);
      const tiltedY = py * ct - pz * st;
      const tiltedZ = py * st + pz * ct;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      if (normal) return [px * cy + tiltedZ * sy, tiltedY, -px * sy + tiltedZ * cy];
      return [x + px * cy + tiltedZ * sy, y + tiltedY, z - px * sy + tiltedZ * cy];
    };
    for (const face of faces) {
      const normal = transform(face[4], true);
      for (const index of [0, 1, 2, 0, 2, 3]) {
        const point = face[index];
        const world = transform([point[0] * half[0], point[1] * half[1], point[2] * half[2]]);
        data.push(world[0], world[1], world[2], normal[0], normal[1], normal[2], red, green, blue);
      }
    }
  }

  function toggleMap(open=!mapOpen) {
    if (!started) return;
    if (open&&inventoryOpen) toggleInventory(false);
    mapOpen=open;
    document.body.classList.toggle("map-open",mapOpen);
    mapOverlay.setAttribute("aria-hidden",String(!mapOpen));
    mapToggle.textContent=mapOpen?"CLOSE MAP [M]":"OPEN MAP [M]";
    keys.clear();
    player.speed=0;
    if (mapOpen) setPrompt("");
    else mapToggle.focus();
  }

  function addOctahedron(data, x, y, z, sizeX, sizeY, sizeZ, color) {
    const [red, green, blue] = Array.isArray(color) ? color : rgb(color);
    const points = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    const faces = [[2,0,4],[2,4,1],[2,1,5],[2,5,0],[3,4,0],[3,1,4],[3,5,1],[3,0,5]];
    for (const face of faces) {
      const a = points[face[0]], b = points[face[1]], c = points[face[2]];
      const ab = [b[0]-a[0], b[1]-a[1], b[2]-a[2]];
      const ac = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
      const n = [ab[1]*ac[2]-ab[2]*ac[1], ab[2]*ac[0]-ab[0]*ac[2], ab[0]*ac[1]-ab[1]*ac[0]];
      const length = Math.hypot(...n) || 1;
      for (const p of [a,b,c]) {
        data.push(x+p[0]*sizeX, y+p[1]*sizeY, z+p[2]*sizeZ, n[0]/length, n[1]/length, n[2]/length, red, green, blue);
      }
    }
  }

  function addCylinder(data, x, y, z, radius, height, color, sides = 8) {
    const [red, green, blue] = Array.isArray(color) ? color : rgb(color);
    for (let i = 0; i < sides; i++) {
      const a0 = i / sides * Math.PI * 2;
      const a1 = (i + 1) / sides * Math.PI * 2;
      const p0 = [Math.cos(a0), 0, Math.sin(a0)];
      const p1 = [Math.cos(a1), 0, Math.sin(a1)];
      const top0 = [x+p0[0]*radius,y+height/2,z+p0[2]*radius];
      const top1 = [x+p1[0]*radius,y+height/2,z+p1[2]*radius];
      const bot0 = [x+p0[0]*radius,y-height/2,z+p0[2]*radius];
      const bot1 = [x+p1[0]*radius,y-height/2,z+p1[2]*radius];
      const nx = Math.cos((a0+a1)/2), nz = Math.sin((a0+a1)/2);
      const vertices = [[top0,nx,0,nz],[bot0,nx,0,nz],[bot1,nx,0,nz],[top0,nx,0,nz],[bot1,nx,0,nz],[top1,nx,0,nz]];
      for (const [p,nxv,nyv,nzv] of vertices) data.push(p[0],p[1],p[2],nxv,nyv,nzv,red,green,blue);
    }
  }

  const ground = rgb(0x56594d);
  const road = rgb(0x363832);
  const concrete = rgb(0x6a675b);
  const brick = rgb(0x574a3e);
  const darkBrick = rgb(0x3b3934);
  const glass = rgb(0x283631);
  const rust = rgb(0x80533c);
  const foliage = rgb(0x34402e);
  const asphaltPatch = rgb(0x292d2a);
  const warningYellow = rgb(0xc1954d);

  addBox(staticData, 0, -.18, 0, 190, .35, 190, ground);
  addBox(staticData, 0, .01, 0, 15, .04, 190, road);
  for (const side of [-1, 1]) {
    addBox(staticData, side*9.1, .035, 0, 3.2, .09, 190, concrete);
    addBox(staticData, side*7.55, .06, 0, .22, .13, 190, 0x777365);
  }
  for (let z = -84; z < 90; z += 12) addBox(staticData, 0, .04, z, .16, .025, 4, 0xb39356);
  for (const z of [-34, 24, 62]) {
    for (let x = -6; x <= 6; x += 2) addBox(staticData,x,.045,z,.85,.025,1.7,0x888576);
  }
  for (const [x,z,width,depth,angle] of [
    [-5,-14,2.4,.16,-.4],[3,-39,3,.18,.28],[-2,47,2.2,.16,-.55],[5,8,2.8,.14,.48]
  ]) addBox(staticData,x,.045,z,width,.025,depth,asphaltPatch,angle);

  for (const [x,z,angle] of [[-2,28,0],[4,-48,.1],[-5,58,-.12]]) {
    addBox(staticData,x,.48,z,4.6,.85,.46,concrete,angle);
    addBox(staticData,x,.94,z,4.55,.08,.49,warningYellow,angle);
    addBox(staticData,x,.49,z,4.35,.18,.5,darkBrick,angle);
    obstacles.push({ x,z,r:2.65 });
  }

  const buildingPlans = [
    [-17,-22,17,14,15], [19,-30,20,18,21], [-22,15,22,17,18],
    [20,23,18,20,13], [-38,-42,22,20,17], [40,-8,23,18,20],
    [-43,37,22,20,14], [42,43,25,19,19], [-17,51,18,17,12],
    [16,-57,20,18,16], [54,57,21,24,14]
  ];
  buildingPlans.forEach(([x,z,w,d,h], index) => {
    addBox(staticData, x, h/2, z, w, h, d, index % 2 ? brick : darkBrick);
    addBox(staticData, x, h+.13, z, w+.45, .26, d+.45, concrete);
    const floors = Math.floor(h / 3.3);
    const columns = Math.max(2, Math.floor(w / 3.4));
    const frontZ = z + d/2 + .035;
    for (let floor = 0; floor < floors; floor++) {
      for (let col = 0; col < columns; col++) {
        const wx = x - w/2 + 1.7 + col*3.4;
        const wy = 1.7 + floor*3.35;
        if (wy > h-.7) continue;
        addBox(staticData, wx, wy, frontZ, 1.35, 1.45, .07, (floor+col+index)%5 ? glass : concrete);
      }
    }
    const sideX=x+w/2+.035;
    for (let floor=0; floor<floors; floor++) {
      for (let col=0; col<Math.max(2,Math.floor(d/4.2)); col++) {
        const wz=z-d/2+2.2+col*4.2;
        const wy=1.7+floor*3.35;
        if (wy<=h-.7) addBox(staticData,sideX,wy,wz,.07,1.35,1.55,(floor+col+index)%4?glass:concrete);
      }
    }
    buildings.push({ x,z,w,d });
    for (let i = 0; i < 7 + index%5; i++) {
      const rx = x + (rand()-.5)*w*1.3, rz = z + (rand()-.5)*d*1.6;
      addBox(staticData, rx,.28,rz,.5+rand()*1.3,.45+rand()*.5,.5+rand()*1.2,i%2?concrete:brick,rand()*Math.PI);
      obstacles.push({x:rx,z:rz,r:.55});
    }
  });

  for (let i = 0; i < 48; i++) {
    const side = rand() < .5 ? -1 : 1;
    const x = side * (12 + rand()*57), z = (rand()-.5)*145;
    if (Math.abs(z) < 13 && Math.abs(x) < 17) continue;
    addCylinder(staticData,x,2.15,z,.2,4.3,0x40372e,7);
    for (let c = 0; c < 3; c++) {
      const cx=x+(rand()-.5)*1.3, cy=3.8+c*.55, cz=z+(rand()-.5)*1.2;
      addOctahedron(staticData,cx,cy,cz,1.65-c*.12,1.5-c*.1,1.45-c*.08,foliage);
    }
  }

  function addCar(x,z,color,yaw) {
    addBox(staticData,x,.65,z,2.15,.72,4.2,color,yaw);
    addBox(staticData,x,1.25,z-.05,1.8,.65,2.05,glass,yaw);
    addBox(staticData,x,1.25,z,1.82,.09,2.12,darkBrick,yaw);
    for (const side of [-1,1]) for (const end of [-1,1]) {
      const wx=x+Math.cos(yaw)*side*1.02+Math.sin(yaw)*end*1.3;
      const wz=z-Math.sin(yaw)*side*1.02+Math.cos(yaw)*end*1.3;
      addCylinder(staticData,wx,.39,wz,.36,.2,0x242623,10);
    }
    obstacles.push({x,z,r:2.05});
  }
  addCar(-4.4,10,0x5a5949,-.16);
  addCar(4.8,-22,0x714c3b,.22);
  addCar(-5.1,39,0x414b43,.35);
  addCar(4.5,56,0x77705b,-.12);

  const streetLamps=[];
  for (let z=-60; z<=65; z+=20) {
    for (const [x,offset] of [[-9.8,0],[9.8,8]]) {
      addCylinder(staticData,x,4,z+offset,.11,8,0x393a34,7);
      addBox(staticData,x,8.08,z+offset,.7,.22,.34,0xb39356);
      streetLamps.push({x,y:8.24,z:z+offset,phase:streetLamps.length*1.7});
    }
  }
  const fireSites=[{x:-10,z:-9,phase:0},{x:11,z:-7,phase:2.1},{x:10,z:17,phase:4.2}];
  const ashParticles=Array.from({length:42},(_,index)=>({
    phase:rand()*Math.PI*2,
    xRate:.7+rand()*.6,
    zRate:.7+rand()*.6,
    size:.018+rand()*.022,
    color:index%3===0?0xb7a982:0x85867d
  }));
  [[-10,-9],[ -10,33],[11,-7],[-3,-47]].forEach(([x,z]) => {
    addCylinder(staticData,x,.6,z,.43,1.2,rust,10);
  });
  [[10,17],[10,-41],[-10,53],[4,27]].forEach(([x,z]) => addBox(staticData,x,.57,z,1.05,1.1,1.05,rust,rand()*.3));
  addBox(staticData,0,.045,68,5,.09,5,0x55584c);
  addBox(staticData,0,.13,68,3.8,.12,3.8,0x837852);
  addBox(staticData,0,.22,68,2.4,.08,2.4,0x363a34);

  const player = { x:0, z:0, y:0, yaw:0, radius:.48, speed:0, verticalSpeed:0, grounded:true, health:100,stepTimer:0 };
  const zombieStarts = [[-14,-4],[13,11],[-8,30],[16,-43],[29,18],[-30,-35],[0,60]];
  const zombies = zombieStarts.map(([x,z],index) => ({
    x,z,originX:x,originZ:z,phase:index*1.7,speed:.45+rand()*.3,yaw:0,
    radius:.38,mode:"patrol",alertTimer:0,searchTimer:0,lastX:x,lastZ:z,attackCooldown:rand()*.7,
    health:100,alive:true,hitFlash:0,dying:false,deathTimer:0,groanCooldown:rand()*2
  }));
  const pickupSpawns = [
    {x:2,z:2,kind:"medkit",amount:1,cache:true},
    {x:-5,z:-10,kind:"ammo",amount:8,cache:true},
    {x:5,z:15,kind:"scrap",amount:2,cache:true},
    {x:-10,z:28,kind:"ammo",amount:8,cache:true},
    {x:8,z:-36,kind:"scrap",amount:2,cache:true},
    {x:-6,z:48,kind:"medkit",amount:1,cache:true},
    {x:11,z:54,kind:"ammo",amount:8,cache:true}
  ];
  let pickups = pickupSpawns.map((pickup,index) => ({...pickup,phase:index*1.3,collected:false}));
  const inventory = { medkit:1,ammo:8,scrap:0 };
  let kills=0, cacheCount=0, gameComplete=false, inventoryOpen=false, mapOpen=false, shotCooldown=0, promptTimer=0,gunshotNoiseTimer=0;
  const cacheGoal=3, killGoal=3, extraction={x:0,z:68};
  const keys = new Set();
  const camera = { x:0, y:4.5, z:-7, targetX:0, targetY:1.15, targetZ:0, yaw:0, pitch:.34, distance:7.2 };
  let started = false, dragging = false, lastX = 0, lastY = 0, elapsed = 0, previousTime = 0;
  let gameOver = false, damageTimer = 0, lastThreat = "", pointerMoved = false, pointerStartX = 0, pointerStartY = 0;
  let soundEnabled=true,audioContext=null,masterGain=null,ambientStarted=false,lastMissionStage=0;
  const healthValue = document.querySelector("#health-value");
  const healthFill = document.querySelector("#health-fill");
  const ammoCount = document.querySelector("#ammo-count");
  const packAmmoCount = document.querySelector("#pack-ammo-count");
  const medkitCount = document.querySelector("#medkit-count");
  const scrapCount = document.querySelector("#scrap-count");
  const killsCount = document.querySelector("#kills-count");
  const threatLabel = document.querySelector("#threat-label");
  const menuTitle = document.querySelector("#menu-title");
  const menuCopy = document.querySelector("#menu-copy");
  const objectiveText = document.querySelector("#mission-progress");
  const damageFlash = document.querySelector("#damage-flash");
  const inventoryPanel = document.querySelector("#inventory-panel");
  const inventoryPrompt = document.querySelector("#interaction-prompt");
  const crosshair = document.querySelector(".crosshair");
  const mapWidget = document.querySelector("#mini-map");
  const fullMap = document.querySelector("#full-map");
  const mapOverlay = document.querySelector("#map-overlay");
  const mapToggle = document.querySelector("#map-toggle");
  const soundToggle = document.querySelector("#sound-toggle");
  const missionName = document.querySelector("#mission-name");
  const missionProgress = document.querySelector("#mission-progress");
  const missionCache = document.querySelector("#mission-cache");
  const missionClear = document.querySelector("#mission-clear");
  const missionExtract = document.querySelector("#mission-extract");
  const missionCacheProgress = document.querySelector("#mission-cache-progress");
  const missionKillProgress = document.querySelector("#mission-kill-progress");
  const missionExtractProgress = document.querySelector("#mission-extract-progress");
  const useMedkitButton = document.querySelector("#use-medkit");
  const craftMedkitButton = document.querySelector("#craft-medkit");

  function updateSoundButton() {
    soundToggle.textContent=soundEnabled?"SOUND ON [V]":"SOUND OFF [V]";
    soundToggle.setAttribute("aria-pressed",String(soundEnabled));
  }
  function ensureAudio() {
    if (!soundEnabled) return;
    if (!audioContext) {
      const AudioContextType=window.AudioContext||window.webkitAudioContext;
      if (!AudioContextType) {
        soundEnabled=false;
        updateSoundButton();
        return;
      }
      audioContext=new AudioContextType();
      masterGain=audioContext.createGain();
      masterGain.gain.value=0;
      masterGain.connect(audioContext.destination);
      if (!ambientStarted) {
        const buffer=audioContext.createBuffer(1,audioContext.sampleRate*2,audioContext.sampleRate);
        const channel=buffer.getChannelData(0);
        for (let i=0;i<channel.length;i++) channel[i]=(Math.random()*2-1)*.32;
        const wind=audioContext.createBufferSource();
        const filter=audioContext.createBiquadFilter();
        const windGain=audioContext.createGain();
        wind.buffer=buffer;
        wind.loop=true;
        filter.type="lowpass";
        filter.frequency.value=430;
        windGain.gain.value=.15;
        wind.connect(filter);
        filter.connect(windGain);
        windGain.connect(masterGain);
        wind.start();
        const drone=audioContext.createOscillator();
        const droneGain=audioContext.createGain();
        drone.type="sine";
        drone.frequency.value=48;
        droneGain.gain.value=.035;
        drone.connect(droneGain);
        droneGain.connect(masterGain);
        drone.start();
        ambientStarted=true;
      }
    }
    if (audioContext.state==="suspended") {
      const resume=audioContext.resume();
      if (resume&&typeof resume.catch==="function") resume.catch((error)=>console.error("Audio could not resume.",error));
    }
    masterGain.gain.setTargetAtTime(.42,audioContext.currentTime,.12);
  }
  function playTone(frequency,duration,volume,type="sine",delay=0,endFrequency=frequency) {
    if (!soundEnabled||!audioContext||!masterGain) return;
    const start=audioContext.currentTime+delay;
    const oscillator=audioContext.createOscillator();
    const gain=audioContext.createGain();
    oscillator.type=type;
    oscillator.frequency.setValueAtTime(frequency,start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1,endFrequency),start+duration);
    gain.gain.setValueAtTime(.001,start);
    gain.gain.exponentialRampToValueAtTime(Math.max(.001,volume),start+.012);
    gain.gain.exponentialRampToValueAtTime(.001,start+duration);
    oscillator.connect(gain);
    gain.connect(masterGain);
    oscillator.start(start);
    oscillator.stop(start+duration+.015);
  }
  function playNoise(duration,cutoff,volume) {
    if (!soundEnabled||!audioContext||!masterGain) return;
    const length=Math.max(1,Math.floor(audioContext.sampleRate*duration));
    const buffer=audioContext.createBuffer(1,length,audioContext.sampleRate);
    const channel=buffer.getChannelData(0);
    for (let i=0;i<length;i++) channel[i]=(Math.random()*2-1)*(1-i/length);
    const source=audioContext.createBufferSource();
    const filter=audioContext.createBiquadFilter();
    const gain=audioContext.createGain();
    source.buffer=buffer;
    filter.type="lowpass";
    filter.frequency.value=cutoff;
    gain.gain.setValueAtTime(volume,audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime+duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    source.start();
  }
  function playFootstep() {
    playNoise(.075,320,.12);
    playTone(78,.07,.045,"triangle",0,54);
  }
  function playGunshot() {
    playNoise(.19,1850,.42);
    playTone(118,.16,.22,"triangle",0,48);
  }
  function playPickup() {
    playTone(570,.12,.09,"sine");
    playTone(790,.16,.08,"sine",.09);
  }
  function playZombieGroan() {
    const pitch=66+Math.random()*24;
    playTone(pitch,.65,.12,"sawtooth",0,pitch*.72);
    playTone(pitch*1.48,.42,.035,"triangle",.04,pitch*1.2);
  }
  function playMissionComplete() {
    [440,554,659].forEach((frequency,index)=>playTone(frequency,.28,.1,"sine",index*.13));
  }
  function playImpact() {
    playNoise(.2,520,.28);
    playTone(92,.2,.12,"sawtooth",0,42);
  }

  function bufferFrom(data, usage) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), usage);
    return { buffer, count: data.length / 9 };
  }
  const staticBuffer = bufferFrom(staticData, gl.STATIC_DRAW);
  const dynamicBuffer = bufferFrom([], gl.DYNAMIC_DRAW);
  const stride = 9 * Float32Array.BYTES_PER_ELEMENT;

  function perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
    return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
  }
  function lookAt(eye, target) {
    let zx=eye[0]-target[0], zy=eye[1]-target[1], zz=eye[2]-target[2];
    let length=Math.hypot(zx,zy,zz)||1; zx/=length; zy/=length; zz/=length;
    let xx=zz, xy=0, xz=-zx;
    length=Math.hypot(xx,xy,xz)||1; xx/=length; xy/=length; xz/=length;
    const yx=zy*xz-zz*xy, yy=zz*xx-zx*xz, yz=zx*xy-zy*xx;
    return new Float32Array([
      xx,yx,zx,0, xy,yy,zy,0, xz,yz,zz,0,
      -(xx*eye[0]+xy*eye[1]+xz*eye[2]),
      -(yx*eye[0]+yy*eye[1]+yz*eye[2]),
      -(zx*eye[0]+zy*eye[1]+zz*eye[2]),1
    ]);
  }
  function bindBuffer(data) {
    gl.bindBuffer(gl.ARRAY_BUFFER, data.buffer);
    gl.enableVertexAttribArray(attributes.position);
    gl.vertexAttribPointer(attributes.position,3,gl.FLOAT,false,stride,0);
    gl.enableVertexAttribArray(attributes.normal);
    gl.vertexAttribPointer(attributes.normal,3,gl.FLOAT,false,stride,3*Float32Array.BYTES_PER_ELEMENT);
    gl.enableVertexAttribArray(attributes.color);
    gl.vertexAttribPointer(attributes.color,3,gl.FLOAT,false,stride,6*Float32Array.BYTES_PER_ELEMENT);
  }

  function addActorBox(data, actor, localX, localY, localZ, w, h, d, color, swing=0) {
    const c=Math.cos(actor.yaw), s=Math.sin(actor.yaw);
    const offsetZ=localZ*Math.cos(swing)-localY*Math.sin(swing);
    const offsetY=localZ*Math.sin(swing)+localY*Math.cos(swing);
    const cx=actor.x+localX*c+offsetZ*s;
    const cy=actor.y+localY+offsetY-localY;
    const cz=actor.z-localX*s+offsetZ*c;
    addBox(data,cx,cy,cz,w,h,d,color,actor.yaw,swing);
  }

  function drawActor(actor,time,moving,isZombie=false) {
    const phase=actor.phase||0;
    const gaitRate=isZombie?5.8:actor.speed>6?11.5:8;
    const swing=moving ? Math.sin(time*gaitRate+phase)*(isZombie?.34:actor.speed>6?.78:.48) : 0;
    const attacking=isZombie&&actor.mode==="attack";
    const falling=isZombie&&actor.dying;
    const bob=moving?Math.abs(Math.sin(time*gaitRate*2+phase))*.045:
      isZombie?Math.sin(time*2+phase)*.025:0;
    const pose={...actor,y:actor.y+bob,yaw:actor.yaw+(isZombie?Math.sin(time*1.7+phase)*.035:0)};
    const leftArm=attacking?1.12:moving?-swing*.62-(isZombie?.28:0):isZombie?-.14+Math.sin(time*1.6+phase)*.045:0;
    const rightArm=attacking?.98:moving?swing*.62-(isZombie?.28:0):isZombie?-.14+Math.sin(time*1.6+phase+1)*.045:0;
    const fallTilt=falling?actor.fallAngle:attacking?-.08:0;
    const torso=isZombie?(actor.hitFlash>0?0xe3c7a2:0x586049):0x343c36;
    const pants=isZombie?0x403e36:0x343b35;
    const skin=isZombie?0x8b9471:0x9b8068;
    addActorBox(dynamicData,pose,0,1.28,0,.7,.82,.4,torso,fallTilt);
    addActorBox(dynamicData,pose,0,1.34,.22,.56,.58,.08,isZombie?0x49483c:0x665b42,fallTilt);
    addActorBox(dynamicData,pose,0,2.02,0,.43,.47,.42,skin,fallTilt);
    addActorBox(dynamicData,pose,0,2.29,0,.49,.13,.49,0x393b34,fallTilt);
    addActorBox(dynamicData,pose,-.44,1.32,attacking?.16:0,.22,.67,.24,torso,leftArm+fallTilt);
    addActorBox(dynamicData,pose,.44,1.32,attacking?.16:0,.22,.67,.24,torso,rightArm+fallTilt);
    addActorBox(dynamicData,pose,-.19,.55,.015,.28,.78,.31,pants,swing+fallTilt);
    addActorBox(dynamicData,pose,.19,.55,.015,.28,.78,.31,pants,-swing+fallTilt);
    addActorBox(dynamicData,pose,-.19,.12,.09,.3,.18,.45,0x292c28,fallTilt);
    addActorBox(dynamicData,pose,.19,.12,.09,.3,.18,.45,0x292c28,fallTilt);
    if (!isZombie) {
      const jumpArm=actor.y>.08?-.55:0;
      addActorBox(dynamicData,pose,0,1.08,-.25,.4,.24,.12,0x80533c);
      addActorBox(dynamicData,pose,.34,1.16,.24,.16,.15,.48,0x292c28,jumpArm);
      addActorBox(dynamicData,pose,.34,1.16,.58,.07,.07,.34,0x626252,jumpArm);
      if (actor.muzzleTimer>0) addActorBox(dynamicData,pose,.34,1.16,.8,.16,.16,.18,0xdca45e,jumpArm);
    }
  }

  function drawPickup(pickup) {
    if (pickup.collected) return;
    const y=.65+Math.sin(elapsed*2.2+pickup.phase)*.12;
    if (pickup.kind==="medkit") {
      addBox(dynamicData,pickup.x,y,pickup.z,.7,.48,.58,0xc9c5ad,elapsed*.25);
      addBox(dynamicData,pickup.x,y+.15,pickup.z,.26,.08,.1,0xb84d3f,elapsed*.25);
      addBox(dynamicData,pickup.x,y+.15,pickup.z,.08,.08,.3,0xb84d3f,elapsed*.25);
    } else if (pickup.kind==="ammo") {
      addBox(dynamicData,pickup.x,y,pickup.z,.62,.48,.52,0xb28c4f,elapsed*.2);
      addBox(dynamicData,pickup.x,y+.02,pickup.z,.66,.12,.14,0x34362e,elapsed*.2);
    } else {
      addOctahedron(dynamicData,pickup.x,y,pickup.z,.4,.38,.4,0x899087);
    }
  }

  function drawExtraction() {
    if (!extractionUnlocked()) return;
    const pulse=.85+Math.sin(elapsed*3)*.15;
    addBox(dynamicData,extraction.x,1.65,extraction.z,.22,3.3,.22,0xb9b988);
    addBox(dynamicData,extraction.x,2.8,extraction.z,.9*pulse,.12,.12,0xb9b988);
    addBox(dynamicData,extraction.x,2.8,extraction.z,.12,.12,.9*pulse,0xb9b988);
    addBox(dynamicData,extraction.x,.45,extraction.z,1.4,.08,1.4,0x8d916d);
  }
  function drawAtmosphere() {
    for (const lamp of streetLamps) {
      const flicker=.82+.18*Math.sin(elapsed*8+lamp.phase);
      addOctahedron(dynamicData,lamp.x,lamp.y,lamp.z,.12*flicker,.19*flicker,.12*flicker,0xe3c384);
    }
    for (const fire of fireSites) {
      const flicker=.82+.18*Math.sin(elapsed*13+fire.phase);
      addOctahedron(dynamicData,fire.x,.92+.08*flicker,fire.z,.2*flicker,.42*flicker,.2*flicker,0xb95632);
      addOctahedron(dynamicData,fire.x+.035,.78+.06*flicker,fire.z,.11*flicker,.24*flicker,.11*flicker,0xe09a4a);
      for (let spark=0;spark<2;spark++) {
        const drift=elapsed*(.42+spark*.17)+fire.phase+spark*2.4;
        addOctahedron(dynamicData,fire.x+Math.sin(drift)*.3,.9+(drift%1.8),fire.z+Math.cos(drift)*.25,.035,.05,.035,0xc88b4e);
      }
    }
    for (const ash of ashParticles) {
      const angle=ash.phase+elapsed*.035;
      const x=player.x+Math.sin(angle)*12*ash.xRate;
      const z=player.z+Math.cos(angle)*12*ash.zRate;
      const y=.7+((elapsed*.22+ash.phase*1.7)%4.5);
      addOctahedron(dynamicData,x,y,z,ash.size,ash.size*1.35,ash.size,ash.color);
    }
  }

  function blocked(x,z,radius=player.radius) {
    if (Math.abs(x)>72 || Math.abs(z)>72) return true;
    for (const item of obstacles) if ((x-item.x)**2+(z-item.z)**2 < (radius+item.r)**2) return true;
    for (const item of buildings) if (Math.abs(x-item.x)<item.w/2+radius && Math.abs(z-item.z)<item.d/2+radius) return true;
    return false;
  }
  function updatePlayer(delta) {
    const fx=Math.sin(camera.yaw), fz=Math.cos(camera.yaw);
    const rx=fz, rz=-fx;
    let mx=0,mz=0;
    if (keys.has("KeyW")||keys.has("ArrowUp")) { mx+=fx; mz+=fz; }
    if (keys.has("KeyS")||keys.has("ArrowDown")) { mx-=fx; mz-=fz; }
    if (keys.has("KeyD")||keys.has("ArrowRight")) { mx+=rx; mz+=rz; }
    if (keys.has("KeyA")||keys.has("ArrowLeft")) { mx-=rx; mz-=rz; }
    const length=Math.hypot(mx,mz);
    if (length>0) { mx/=length; mz/=length; }
    const sprint=length>0&&(keys.has("ShiftLeft")||keys.has("ShiftRight"));
    player.speed=length===0?0:(sprint?7.1:4.2);
    const dx=mx*player.speed*delta,dz=mz*player.speed*delta;
    if (!blocked(player.x+dx,player.z)) player.x+=dx;
    if (!blocked(player.x,player.z+dz)) player.z+=dz;
    if (length>0) player.yaw=Math.atan2(mx,mz);
    if (player.grounded&&keys.has("Space")) { player.verticalSpeed=6.3; player.grounded=false; }
    if (!player.grounded) {
      player.verticalSpeed-=17*delta;
      player.y+=player.verticalSpeed*delta;
      if (player.y<=0) { player.y=0; player.verticalSpeed=0; player.grounded=true; }
    }
    if (length>0&&player.grounded) {
      player.stepTimer-=delta;
      if (player.stepTimer<=0) {
        playFootstep();
        player.stepTimer=sprint?.3:.43;
      }
    } else player.stepTimer=0;
  }

  function hasLineOfSight(x,z) {
    const dx=player.x-x,dz=player.z-z;
    const distance=Math.hypot(dx,dz);
    const steps=Math.ceil(distance*1.5);
    for (let step=1;step<steps;step++) {
      const t=step/steps, px=x+dx*t, pz=z+dz*t;
      if (buildings.some((item) => Math.abs(px-item.x)<item.w/2 && Math.abs(pz-item.z)<item.d/2)) return false;
    }
    return true;
  }

  function updateHealth() {
    healthValue.textContent=String(Math.ceil(player.health));
    healthFill.style.width=`${Math.max(0,player.health)}%`;
    healthFill.style.background=player.health<=30?"#bd5746":"";
    if (useMedkitButton) useMedkitButton.disabled=inventory.medkit===0||player.health>=100;
  }

  function updateInventory() {
    ammoCount.textContent=String(inventory.ammo);
    packAmmoCount.textContent=String(inventory.ammo);
    medkitCount.textContent=String(inventory.medkit);
    scrapCount.textContent=String(inventory.scrap);
    killsCount.textContent=String(kills);
    useMedkitButton.disabled=inventory.medkit===0||player.health>=100;
    craftMedkitButton.disabled=inventory.scrap<2||inventory.medkit>=5;
    updateHealth();
  }

  function extractionUnlocked() {
    return cacheCount>=cacheGoal&&kills>=killGoal;
  }

  function updateMissions() {
    const cachesComplete=cacheCount>=cacheGoal;
    const killsComplete=kills>=killGoal;
    const stage=gameComplete?3:killsComplete?2:cachesComplete?1:0;
    if (stage>lastMissionStage) playMissionComplete();
    lastMissionStage=stage;
    missionCache.classList.toggle("complete",cachesComplete);
    missionClear.classList.toggle("complete",killsComplete);
    missionExtract.classList.toggle("complete",gameComplete);
    missionExtract.classList.toggle("active",!gameComplete&&cachesComplete&&killsComplete);
    missionCache.classList.toggle("active",!cachesComplete);
    missionClear.classList.toggle("active",cachesComplete&&!killsComplete);

    missionCacheProgress.textContent=`Collect ${cacheGoal} field caches · ${Math.min(cacheCount,cacheGoal)}/${cacheGoal}`;
    missionKillProgress.textContent=`Eliminate ${killGoal} wanderers · ${Math.min(kills,killGoal)}/${killGoal}`;
    missionExtractProgress.textContent=gameComplete?"Extraction complete · Zone secured":
      extractionUnlocked()?"Reach the evac beacon and press E to extract.":
      "Complete the supply and threat objectives to reveal the evac point.";

    if (gameComplete) {
      missionName.textContent="MISSION COMPLETE";
      missionProgress.textContent="Evacuation successful · Zone secured";
    } else if (!cachesComplete) {
      missionName.textContent="MISSION 01 / SUPPLY RUN";
      missionProgress.textContent=`Find field caches · ${Math.min(cacheCount,cacheGoal)}/${cacheGoal}`;
    } else if (!killsComplete) {
      missionName.textContent="MISSION 02 / CLEAR THE STREETS";
      missionProgress.textContent=`Eliminate wanderers · ${Math.min(kills,killGoal)}/${killGoal}`;
    } else {
      missionName.textContent="MISSION 03 / EXTRACTION";
      missionProgress.textContent="Evac point marked · Reach beacon and press E";
    }
  }

  function setPrompt(message,duration=0) {
    inventoryPrompt.textContent=message;
    inventoryPrompt.classList.toggle("visible",Boolean(message));
    inventoryPrompt.dataset.temporary=duration?"true":"";
    window.clearTimeout(promptTimer);
    if (message&&duration) promptTimer=window.setTimeout(() => {
      inventoryPrompt.classList.remove("visible");
      inventoryPrompt.dataset.temporary="";
    },duration);
  }

  function nearestPickup() {
    let nearest=null,nearestDistance=2.35;
    for (const pickup of pickups) {
      if (pickup.collected) continue;
      const distance=Math.hypot(player.x-pickup.x,player.z-pickup.z);
      if (distance<nearestDistance&&hasLineOfSight(pickup.x,pickup.z)) {
        nearest=pickup;
        nearestDistance=distance;
      }
    }
    return nearest;
  }

  function updateInteractionPrompt() {
    if (extractionUnlocked()&&Math.hypot(player.x-extraction.x,player.z-extraction.z)<4.2) {
      setPrompt("[E] EXTRACT FROM QUARANTINE ZONE");
      return;
    }
    const pickup=nearestPickup();
    if (!pickup) {
      if (!inventoryPrompt.dataset.temporary) setPrompt("");
      return;
    }
    inventoryPrompt.dataset.temporary="";
    const names={medkit:"MEDKIT",ammo:"RIFLE AMMO",scrap:"SCRAP"};
    setPrompt(`[E] COLLECT ${names[pickup.kind]} +${pickup.amount}`);
  }

  function collectPickup() {
    if (extractionUnlocked()&&Math.hypot(player.x-extraction.x,player.z-extraction.z)<4.2) {
      completeRun();
      return;
    }
    const pickup=nearestPickup();
    if (!pickup) {
      inventoryPrompt.dataset.temporary="true";
      setPrompt("NO SUPPLIES IN REACH",900);
      return;
    }
    pickup.collected=true;
    inventory[pickup.kind]+=pickup.amount;
    if (pickup.cache) cacheCount++;
    playPickup();
    inventoryPrompt.dataset.temporary="true";
    setPrompt(`${pickup.kind.toUpperCase()} +${pickup.amount} ADDED`,850);
    updateInventory();
    updateMissions();
  }

  function toggleInventory(open=!inventoryOpen) {
    if (open&&mapOpen) toggleMap(false);
    inventoryOpen=open;
    document.body.classList.toggle("inventory-open",inventoryOpen);
    inventoryPanel.setAttribute("aria-hidden",String(!inventoryOpen));
    keys.clear();
    player.speed=0;
    if (inventoryOpen) {
      inventoryPrompt.dataset.temporary="";
      setPrompt("");
      updateInventory();
      useMedkitButton.focus();
    } else if (started) {
      canvas.focus({preventScroll:true});
    }
  }

  function useMedkit() {
    if (inventory.medkit===0||player.health>=100) return;
    inventory.medkit--;
    player.health=Math.min(100,player.health+40);
    playTone(390,.18,.08,"sine",0,620);
    updateInventory();
    setPrompt("MEDKIT USED · +40 VITALITY",900);
  }

  function craftMedkit() {
    if (inventory.scrap<2||inventory.medkit>=5) return;
    inventory.scrap-=2;
    inventory.medkit++;
    playTone(280,.12,.09,"square",0,560);
    updateInventory();
    setPrompt("MEDKIT CRAFTED",900);
  }

  function completeRun() {
    gameComplete=true;
    started=false;
    inventoryOpen=false;
    mapOpen=false;
    keys.clear();
    document.body.classList.remove("playing","inventory-open","map-open","defeated");
    document.body.classList.add("victory");
    inventoryPanel.setAttribute("aria-hidden","true");
    mapOverlay.setAttribute("aria-hidden","true");
    menuTitle.innerHTML="ZONE<span>SECURED</span>";
    menuCopy.textContent="The last wanderer has fallen. For now, the quarantine zone belongs to you.";
    objectiveText.textContent="— Zone secured";
    startButton.textContent="Start another run";
    overlay.classList.remove("hidden");
    setPrompt("");
    updateMissions();
    updateThreatLabel();
  }

  function shoot() {
    if (!started||inventoryOpen||mapOpen||gameOver||gameComplete) return;
    const now=performance.now();
    if (now<shotCooldown) return;
    shotCooldown=now+360;
    player.muzzleTimer=.09;
    player.yaw=camera.yaw;
    if (inventory.ammo<=0) {
      playTone(165,.13,.06,"square",0,90);
      setPrompt("OUT OF AMMO — SCAVENGE FOR ROUNDS",850);
      return;
    }
    inventory.ammo--;
    playGunshot();
    gunshotNoiseTimer=.7;
    updateInventory();
    const dx=Math.sin(camera.yaw),dz=Math.cos(camera.yaw);
    let target=null,targetDistance=Infinity;
    for (const zombie of zombies) {
      if (!zombie.alive) continue;
      const zx=zombie.x-player.x,zz=zombie.z-player.z;
      const forward=zx*dx+zz*dz;
      const distance=Math.hypot(zx,zz);
      const lateral=Math.abs(zx*dz-zz*dx);
      if (forward>0&&forward<28&&lateral<.6+forward*.035&&distance<targetDistance&&hasLineOfSight(zombie.x,zombie.z)) {
        target=zombie;
        targetDistance=distance;
      }
    }
    if (!target) {
      setPrompt("SHOT MISSED",450);
      return;
    }
    target.health-=50;
    target.hitFlash=.18;
    crosshair.classList.add("hit");
    window.setTimeout(() => crosshair.classList.remove("hit"),130);
    if (target.health<=0) {
      target.alive=false;
      target.dying=true;
      target.deathTimer=.85;
      target.fallAngle=0;
      target.mode="dead";
      kills++;
      pickups.push({x:target.x,z:target.z,kind:"scrap",amount:1,phase:elapsed,collected:false,cache:false});
      setPrompt("WANDERER ELIMINATED · +1 SCRAP",900);
      updateInventory();
      updateMissions();
    } else {
      setPrompt("HIT CONFIRMED",400);
    }
  }

  function damagePlayer(amount) {
    player.health=Math.max(0,player.health-amount);
    camera.shake=.42;
    playImpact();
    updateHealth();
    damageFlash.classList.add("show");
    window.clearTimeout(damageTimer);
    damageTimer=window.setTimeout(() => damageFlash.classList.remove("show"),180);
    if (player.health===0) {
      gameOver=true;
      started=false;
      inventoryOpen=false;
      mapOpen=false;
      keys.clear();
      document.body.classList.remove("playing","inventory-open","map-open");
      inventoryPanel.setAttribute("aria-hidden","true");
      mapOverlay.setAttribute("aria-hidden","true");
      document.body.classList.add("defeated");
      menuTitle.innerHTML="YOU WERE<span>OVERRUN</span>";
      menuCopy.textContent="The quarantine zone has claimed another survivor. Catch your breath and try a different route.";
      objectiveText.textContent="— Run ended";
      startButton.textContent="Restart run";
      overlay.classList.remove("hidden");
    }
  }

  function updateThreatLabel() {
    const living=zombies.filter((zombie) => zombie.alive);
    const hunting=living.filter((zombie) => zombie.mode==="chase"||zombie.mode==="attack").length;
    const searching=living.some((zombie) => zombie.mode==="investigate"||zombie.mode==="search");
    const status=gameComplete?"THREAT LEVEL: CLEARED":
      gameOver?"THREAT LEVEL: OVERRUN":
      hunting>2?"THREAT LEVEL: HIGH":
      hunting>0?"THREAT LEVEL: HUNTED":
      searching?"THREAT LEVEL: ALERT":"THREAT LEVEL: LOW";
    if (status!==lastThreat) {
      threatLabel.textContent=status;
      lastThreat=status;
    }
  }

  function moveZombie(zombie,targetX,targetZ,delta,speed) {
    const dx=targetX-zombie.x,dz=targetZ-zombie.z;
    const distance=Math.hypot(dx,dz);
    if (distance<.12) return;
    const heading=Math.atan2(dx,dz);
    const offsets=[0,.48,-.48,.95,-.95,1.48,-1.48,2.15,-2.15,Math.PI];
    const step=Math.min(distance,speed*delta);
    let chosen=null;
    for (const offset of offsets) {
      const angle=heading+offset;
      const vx=Math.sin(angle),vz=Math.cos(angle);
      if (!blocked(zombie.x+vx*step,zombie.z+vz*step,zombie.radius)) {
        chosen={angle,vx,vz};
        break;
      }
    }
    if (!chosen) return;
    zombie.x+=chosen.vx*step;
    zombie.z+=chosen.vz*step;
    zombie.yaw=chosen.angle;
  }

  function updateZombies(delta) {
    gunshotNoiseTimer=Math.max(0,gunshotNoiseTimer-delta);
    for (const zombie of zombies) {
      if (gameOver||gameComplete) break;
      if (!zombie.alive) {
        if (zombie.dying) {
          zombie.deathTimer=Math.max(0,zombie.deathTimer-delta);
          zombie.fallAngle=1.35*(1-zombie.deathTimer/.85);
          if (zombie.deathTimer===0) zombie.dying=false;
        }
        continue;
      }
      zombie.moving=false;
      zombie.groanCooldown=Math.max(0,zombie.groanCooldown-delta);
      const previousMode=zombie.mode;
      zombie.attackCooldown=Math.max(0,zombie.attackCooldown-delta);
      zombie.hitFlash=Math.max(0,zombie.hitFlash-delta);
      const dx=player.x-zombie.x,dz=player.z-zombie.z;
      const distance=Math.hypot(dx,dz);
      const visible=distance<=17&&hasLineOfSight(zombie.x,zombie.z);
      const noiseRange=gunshotNoiseTimer>0?32:player.speed>6?26:player.speed>0?8:0;
      const heard=distance<=noiseRange;

      if (visible) {
        zombie.lastX=player.x;
        zombie.lastZ=player.z;
        zombie.alertTimer=5;
        zombie.searchTimer=0;
        zombie.mode=distance<1.65&&player.y<.55?"attack":"chase";
      } else if (heard) {
        zombie.lastX=player.x;
        zombie.lastZ=player.z;
        zombie.alertTimer=4;
        if (zombie.mode==="patrol"||zombie.mode==="search"||zombie.mode==="attack") zombie.mode="investigate";
      } else if (zombie.mode==="attack") {
        zombie.mode="chase";
      } else if (zombie.alertTimer>0) {
        zombie.alertTimer=Math.max(0,zombie.alertTimer-delta);
        if (zombie.alertTimer===0) {
          zombie.mode="search";
          zombie.searchTimer=3;
        }
      } else if (zombie.mode==="search") {
        zombie.searchTimer-=delta;
        if (zombie.searchTimer<=0) zombie.mode="patrol";
      } else if (zombie.mode==="attack") {
        zombie.mode="patrol";
      }
      if (zombie.mode==="chase"&&previousMode!=="chase"&&zombie.groanCooldown===0) {
        playZombieGroan();
        zombie.groanCooldown=4.5;
      }

      let targetX,targetZ,speed=zombie.speed;
      if (zombie.mode==="chase"||zombie.mode==="attack"||zombie.mode==="investigate") {
        targetX=zombie.lastX;
        targetZ=zombie.lastZ;
        speed=zombie.mode==="investigate"?.9:1.5;
        if (zombie.mode==="investigate"&&Math.hypot(targetX-zombie.x,targetZ-zombie.z)<1.4) {
          zombie.mode="search";
          zombie.searchTimer=3;
        }
      } else if (zombie.mode==="search") {
        const searchAngle=elapsed*.7+zombie.phase;
        targetX=zombie.lastX+Math.sin(searchAngle)*3;
        targetZ=zombie.lastZ+Math.cos(searchAngle)*3;
        speed=.75;
      } else {
        const patrolAngle=elapsed*.23+zombie.phase;
        targetX=zombie.originX+Math.sin(patrolAngle)*2.8;
        targetZ=zombie.originZ+Math.cos(patrolAngle*.8)*2.8;
      }

      if (zombie.mode==="attack"&&zombie.attackCooldown===0) {
        damagePlayer(7);
        zombie.attackCooldown=1.6;
      }
      if (gameOver) break;
      if (zombie.mode==="attack") zombie.yaw=Math.atan2(dx,dz);
      else {
        const beforeX=zombie.x,beforeZ=zombie.z;
        moveZombie(zombie,targetX,targetZ,delta,speed);
        zombie.moving=Math.hypot(zombie.x-beforeX,zombie.z-beforeZ)>.002;
      }
    }
    updateThreatLabel();
  }

  function updateCamera(delta) {
    const horizontal=Math.cos(camera.pitch)*camera.distance;
    const targetX=player.x-Math.sin(camera.yaw)*horizontal;
    const targetY=player.y+1.55+Math.sin(camera.pitch)*camera.distance;
    const targetZ=player.z-Math.cos(camera.yaw)*horizontal;
    const smoothing=1-Math.exp(-5*delta);
    camera.x+=(targetX-camera.x)*smoothing;
    camera.y+=(targetY-camera.y)*smoothing;
    camera.z+=(targetZ-camera.z)*smoothing;
    camera.shake=Math.max(0,(camera.shake||0)-delta*1.7);
    camera.targetX=player.x+Math.sin(camera.yaw)*2.5;
    camera.targetY=player.y+1.35;
    camera.targetZ=player.z+Math.cos(camera.yaw)*2.5;
  }

  function drawMap(canvas,range) {
    const context=canvas.getContext("2d");
    const size=canvas.width, middle=size/2, scale=size/(range*2);
    context.clearRect(0,0,size,size);
    context.fillStyle="#141a17";
    context.fillRect(0,0,size,size);
    context.save();
    if (canvas===mapWidget) {
      context.beginPath();
      context.arc(middle,middle,middle-1,0,Math.PI*2);
      context.clip();
    }
    const point=(x,z)=>[middle+(x-player.x)*scale,middle+(z-player.z)*scale];
    context.fillStyle="#343832";
    const roadX=point(0,0)[0];
    context.fillRect(roadX-7.5*scale,0,15*scale,size);
    context.fillStyle="#777365";
    context.fillRect(roadX-10.7*scale,0,3.1*scale,size);
    context.fillRect(roadX+7.6*scale,0,3.1*scale,size);
    context.strokeStyle="rgba(200,185,130,.32)";
    context.lineWidth=Math.max(1,scale*.12);
    for (let z=-84;z<90;z+=12) {
      const [,py]=point(0,z);
      context.beginPath();
      context.moveTo(roadX,py-2*scale);
      context.lineTo(roadX,py+2*scale);
      context.stroke();
    }
    context.fillStyle="#575147";
    for (const building of buildings) {
      const [x,y]=point(building.x,building.z);
      context.fillRect(x-building.w*scale/2,y-building.d*scale/2,building.w*scale,building.d*scale);
    }
    for (const pickup of pickups) {
      if (pickup.collected) continue;
      const [x,y]=point(pickup.x,pickup.z);
      context.fillStyle=pickup.kind==="medkit"?"#cf6651":pickup.kind==="ammo"?"#d0a958":"#9aa49a";
      context.beginPath();
      context.arc(x,y,Math.max(2,scale*.62),0,Math.PI*2);
      context.fill();
    }
    for (const zombie of zombies) {
      if (!zombie.alive) continue;
      const [x,y]=point(zombie.x,zombie.z);
      context.fillStyle=zombie.mode==="attack"?"#ff594d":"#bd5746";
      context.beginPath();
      context.arc(x,y,Math.max(2.3,scale*.72),0,Math.PI*2);
      context.fill();
    }
    if (extractionUnlocked()) {
      const [x,y]=point(extraction.x,extraction.z);
      context.strokeStyle="#b9b988";
      context.lineWidth=2;
      context.beginPath();
      context.arc(x,y,Math.max(5,scale*1.7),0,Math.PI*2);
      context.stroke();
      context.fillStyle="#b9b988";
      context.fillRect(x-1,y-1,2,2);
    }
    context.save();
    context.translate(middle,middle);
    context.rotate(player.yaw);
    context.fillStyle="#ece9db";
    context.beginPath();
    context.moveTo(0,7);
    context.lineTo(-5,-5);
    context.lineTo(0,-2);
    context.lineTo(5,-5);
    context.closePath();
    context.fill();
    context.restore();
    context.restore();
    context.strokeStyle="rgba(236,233,219,.22)";
    context.lineWidth=1;
    context.beginPath();
    context.arc(middle,middle,middle-1,0,Math.PI*2);
    context.stroke();
  }

  function resize() {
    const ratio=Math.min(window.devicePixelRatio||1,1.75);
    const width=Math.max(1,Math.floor(canvas.clientWidth*ratio));
    const height=Math.max(1,Math.floor(canvas.clientHeight*ratio));
    if (canvas.width!==width||canvas.height!==height) {
      canvas.width=width; canvas.height=height;
      gl.viewport(0,0,width,height);
    }
  }
  function toggleSound() {
    soundEnabled=!soundEnabled;
    updateSoundButton();
    if (soundEnabled) ensureAudio();
    else if (audioContext&&masterGain) masterGain.gain.setTargetAtTime(0,audioContext.currentTime,.08);
  }
  function startGame() {
    if (gameOver||gameComplete) resetRun();
    ensureAudio();
    started=true;
    overlay.classList.add("hidden");
    document.body.classList.add("playing");
    previousTime=performance.now();
  }
  function resetRun() {
    gameOver=false;
    gameComplete=false;
    inventoryOpen=false;
    mapOpen=false;
    player.x=0; player.z=0; player.y=0;
    player.speed=0; player.verticalSpeed=0; player.grounded=true; player.health=100; player.muzzleTimer=0; player.stepTimer=0;
    player.yaw=0;
    camera.yaw=0; camera.pitch=.34; camera.distance=7.2;
    camera.x=0; camera.y=4.5; camera.z=-7;
    camera.shake=0;
    shotCooldown=0;
    gunshotNoiseTimer=0;
    kills=0;
    cacheCount=0;
    lastMissionStage=0;
    inventory.medkit=1; inventory.ammo=8; inventory.scrap=0;
    pickups=pickupSpawns.map((pickup,index) => ({...pickup,phase:index*1.3,collected:false}));
    for (const zombie of zombies) {
      zombie.x=zombie.originX; zombie.z=zombie.originZ; zombie.yaw=0;
      zombie.mode="patrol"; zombie.alertTimer=0; zombie.searchTimer=0;
      zombie.lastX=zombie.originX; zombie.lastZ=zombie.originZ;
      zombie.attackCooldown=rand()*.7;
      zombie.health=100; zombie.alive=true; zombie.hitFlash=0; zombie.dying=false; zombie.deathTimer=0; zombie.fallAngle=0; zombie.groanCooldown=rand()*2;
    }
    objectiveText.textContent="— Stay alert and survive the quarantine zone";
    menuTitle.innerHTML="LAST<span>LIGHT</span>";
    menuCopy.textContent="The city went quiet three days ago. You are not alone out there. Keep moving, keep your head down, and see what remains.";
    startButton.textContent="Enter the zone";
    document.body.classList.remove("defeated","victory","inventory-open");
    document.body.classList.remove("map-open");
    inventoryPanel.setAttribute("aria-hidden","true");
    mapOverlay.setAttribute("aria-hidden","true");
    lastThreat="";
    updateInventory();
    updateMissions();
  }
  function pauseGame() {
    if (inventoryOpen) toggleInventory(false);
    if (mapOpen) toggleMap(false);
    started=false;
    overlay.classList.remove("hidden");
    startButton.textContent="Resume game";
    document.body.classList.remove("playing");
    setPrompt("");
    keys.clear();
  }
  startButton.addEventListener("click",startGame);
  soundToggle.addEventListener("click",toggleSound);
  useMedkitButton.addEventListener("click",useMedkit);
  craftMedkitButton.addEventListener("click",craftMedkit);
  document.querySelector("#close-inventory").addEventListener("click",() => toggleInventory(false));
  mapToggle.addEventListener("click",() => toggleMap());
  document.querySelector("#close-map").addEventListener("click",() => toggleMap(false));
  window.addEventListener("keydown",(event) => {
    if (["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","KeyI","KeyM","KeyE","KeyH","KeyF","KeyV"].includes(event.code)) event.preventDefault();
    if (event.code==="KeyV"&&!event.repeat) { toggleSound(); return; }
    if (event.code==="KeyI"&&!event.repeat&&started) { toggleInventory(); return; }
    if (event.code==="KeyM"&&!event.repeat&&started) { toggleMap(); return; }
    if (mapOpen) {
      if (event.code==="Escape") toggleMap(false);
      return;
    }
    if (inventoryOpen) {
      if (event.code==="Escape") toggleInventory(false);
      return;
    }
    if (event.code==="Escape"&&started) { pauseGame(); return; }
    if (!started) return;
    if (event.repeat&&(event.code==="KeyE"||event.code==="KeyH"||event.code==="KeyF")) return;
    if (event.code==="KeyE") { collectPickup(); return; }
    if (event.code==="KeyH") { useMedkit(); return; }
    if (event.code==="KeyF") { shoot(); return; }
    keys.add(event.code);
  });
  window.addEventListener("keyup",(event) => keys.delete(event.code));
  window.addEventListener("blur",() => keys.clear());
  canvas.addEventListener("pointerdown",(event) => {
    if (!started||inventoryOpen||mapOpen) return;
    dragging=true; lastX=event.clientX; lastY=event.clientY;
    pointerStartX=event.clientX; pointerStartY=event.clientY;
    pointerMoved=false;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointerup",() => { dragging=false; });
  canvas.addEventListener("pointercancel",() => { dragging=false; });
  canvas.addEventListener("pointermove",(event) => {
    if (!dragging||!started||inventoryOpen) return;
    if (Math.hypot(event.clientX-pointerStartX,event.clientY-pointerStartY)>4) pointerMoved=true;
    camera.yaw-=(event.clientX-lastX)*.006;
    camera.pitch=Math.max(.12,Math.min(.82,camera.pitch+(event.clientY-lastY)*.004));
    lastX=event.clientX; lastY=event.clientY;
  });
  canvas.addEventListener("wheel",(event) => {
    camera.distance=Math.max(4.2,Math.min(11,camera.distance+event.deltaY*.006));
  },{passive:true});
  canvas.addEventListener("contextmenu",(event) => event.preventDefault());
  canvas.addEventListener("click",() => {
    if (!pointerMoved) shoot();
    pointerMoved=false;
  });

  function frame(now) {
    requestAnimationFrame(frame);
    resize();
    const delta=Math.min((now-previousTime)/1000,.05);
    previousTime=now;
    elapsed+=delta;
    if (started&&!inventoryOpen&&!mapOpen) {
      updatePlayer(delta);
      updateZombies(delta);
      updateInteractionPrompt();
      player.muzzleTimer=Math.max(0,(player.muzzleTimer||0)-delta);
    }
    updateCamera(delta);
    dynamicData.length=0;
    drawActor(player,elapsed,player.speed>0);
    zombies.forEach((zombie) => { if (zombie.alive||zombie.dying) drawActor(zombie,elapsed,zombie.alive&&zombie.moving,true); });
    pickups.forEach(drawPickup);
    drawExtraction();
    drawAtmosphere();
    drawMap(mapWidget,34);
    if (mapOpen) drawMap(fullMap,72);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.projection,false,perspective(Math.PI/3,canvas.width/canvas.height,.1,220));
    const shake=camera.shake||0;
    const eyeX=camera.x+Math.sin(elapsed*53)*shake*.035;
    const eyeY=camera.y+Math.cos(elapsed*41)*shake*.025;
    const eyeZ=camera.z;
    gl.uniformMatrix4fv(uniforms.view,false,lookAt([eyeX,eyeY,eyeZ],[camera.targetX,camera.targetY,camera.targetZ]));
    gl.uniform3f(uniforms.camera,eyeX,eyeY,eyeZ);
    gl.uniform3f(uniforms.light,-.42+.025*Math.sin(elapsed*.03),.82,.36);
    gl.uniform3f(uniforms.lightColor,.88,.75+.025*Math.sin(elapsed*.12),.61);
    gl.uniform3f(uniforms.ambientColor,.34,.35,.32);
    gl.uniform3f(uniforms.fog,.36,.37,.34);
    gl.uniform2f(uniforms.resolution,canvas.width,canvas.height);
    gl.uniform1f(uniforms.time,elapsed);
    bindBuffer(staticBuffer);
    gl.drawArrays(gl.TRIANGLES,0,staticBuffer.count);
    gl.bindBuffer(gl.ARRAY_BUFFER,dynamicBuffer.buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(dynamicData),gl.DYNAMIC_DRAW);
    bindBuffer(dynamicBuffer);
    gl.drawArrays(gl.TRIANGLES,0,dynamicData.length/9);
  }
  updateInventory();
  updateMissions();
  updateThreatLabel();
  requestAnimationFrame(frame);
})();
