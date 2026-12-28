// Level definitions for G0746: Kinetic Catoptric
// Logical canvas coordinates: 1280 x 720
// All mirror angles represent the outward reflection NORMAL in degrees.

const LEVELS = [
  {
    id: 1,
    name: "The Outer Dome",
    timeLimit: 120,
    emitter: { x: 260, y: 78, dirX: 0, dirY: 1, width: 52 },
    reflector: {
      x: 260,
      y: 530,
      length: 112,
      initialAngleDeg: -72, // Slightly off from -45 deg target so player tilts it
      minAngleDeg: -145,
      maxAngleDeg: -10
    },
    mirrors: [
      {
        id: "m1",
        label: "M1",
        x: 780,
        y: 530,
        length: 104,
        angleDeg: -90, // Target is -135 (225) to bounce right -> up
        targetHintDeg: -135,
        switchId: "s1"
      }
    ],
    switches: [
      {
        id: "s1",
        label: "SWITCH 1",
        keyHint: "E",
        x: 920,
        y: 585,
        targetMirrorIds: ["m1"],
        stepDeg: -45 // Each press rotates 45 degrees counter-clockwise
      }
    ],
    receivers: [
      {
        id: "r1",
        label: "R1",
        x: 780,
        y: 205,
        radius: 30,
        chargeTime: 1.6
      }
    ],
    obstacles: [],
    sculptures: [
      { x: 110, y: 230, radius: 74, blades: 5, baseSpeed: 0.9, dir: 1 },
      { x: 1125, y: 200, radius: 92, blades: 6, baseSpeed: 0.72, dir: -1 },
      { x: 520, y: 170, radius: 58, blades: 4, baseSpeed: 1.1, dir: 1 }
    ],
    sconces: [
      { x: 140, y: 420 },
      { x: 1110, y: 460 }
    ],
    wind: {
      steadyMin: 10,
      steadyMax: 13,
      warningDuration: 3.0,
      lullMin: 3.2,
      lullMax: 3.8,
      unpredictable: false
    },
    tutorialHints: [
      {
        x: 260,
        y: 622,
        text: "DRAG OR [A/D] TO TILT REFLECTOR",
        condition: "reflector_moved"
      },
      {
        x: 920,
        y: 635,
        text: "CLICK OR [E] TO ROTATE MIRROR 45°",
        condition: "switch_used"
      },
      {
        x: 780,
        y: 148,
        text: "HOLD SUNLIGHT ON RECEIVER TO CHARGE",
        condition: "receiver_charged"
      }
    ]
  },
  {
    id: 2,
    name: "The Pendulum Vault",
    timeLimit: 150,
    emitter: { x: 190, y: 78, dirX: 0, dirY: 1, width: 52 },
    reflector: {
      x: 190,
      y: 540,
      length: 112,
      initialAngleDeg: -68, // Target is -45 to hit Mirror 1 horizontally
      minAngleDeg: -145,
      maxAngleDeg: -10
    },
    mirrors: [
      {
        id: "m1",
        label: "M1",
        x: 560,
        y: 540,
        length: 100,
        angleDeg: -90, // Target -135 (right -> up)
        switchId: "s1"
      },
      {
        id: "m2",
        label: "M2",
        x: 560,
        y: 210,
        length: 100,
        angleDeg: 0, // Target 135 (up -> left to R2) OR 45 (up -> right to M3)
        switchId: "s2"
      },
      {
        id: "m3",
        label: "M3",
        x: 880,
        y: 210,
        length: 100,
        angleDeg: 90, // Target 135 (right -> down to R1)
        switchId: "s3"
      }
    ],
    switches: [
      {
        id: "s1",
        label: "SW 1",
        keyHint: "1",
        x: 685,
        y: 595,
        targetMirrorIds: ["m1"],
        stepDeg: -45
      },
      {
        id: "s2",
        label: "SW 2",
        keyHint: "2",
        x: 560,
        y: 120,
        targetMirrorIds: ["m2"],
        stepDeg: 45
      },
      {
        id: "s3",
        label: "SW 3",
        keyHint: "3",
        x: 1015,
        y: 210,
        targetMirrorIds: ["m3"],
        stepDeg: 45
      }
    ],
    receivers: [
      {
        id: "r1",
        label: "R1",
        x: 880,
        y: 515,
        radius: 30,
        chargeTime: 1.8
      },
      {
        id: "r2",
        label: "R2",
        x: 330,
        y: 210,
        radius: 30,
        chargeTime: 1.8
      }
    ],
    obstacles: [
      {
        type: "pendulum",
        pivotX: 430,
        pivotY: 315,
        armLength: 150,
        bobRadius: 24,
        maxAngleDeg: 58,
        speed: 1.45,
        phase: 0.4
      },
      {
        type: "shutter",
        x: 880,
        y: 365,
        width: 112,
        height: 22,
        amplitudeX: 115,
        speed: 1.25,
        phase: 1.2
      }
    ],
    sculptures: [
      { x: 95, y: 240, radius: 78, blades: 5, baseSpeed: 1.05, dir: 1 },
      { x: 1155, y: 185, radius: 98, blades: 7, baseSpeed: 0.85, dir: -1 },
      { x: 1140, y: 520, radius: 66, blades: 4, baseSpeed: 1.15, dir: 1 },
      { x: 370, y: 400, radius: 52, blades: 6, baseSpeed: 0.9, dir: -1 }
    ],
    sconces: [
      { x: 120, y: 430 },
      { x: 730, y: 410 },
      { x: 1130, y: 360 }
    ],
    wind: {
      steadyMin: 5.5,
      steadyMax: 9.5,
      warningDuration: 2.3,
      lullMin: 2.8,
      lullMax: 4.8,
      unpredictable: true
    },
    tutorialHints: []
  }
];
