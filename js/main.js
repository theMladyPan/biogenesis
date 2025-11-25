const canvas = document.getElementById('simCanvas');
const ctx = canvas.getContext('2d');
const uiStats = {
    orgs: document.getElementById('org-count'),
    cells: document.getElementById('cell-count'),
    fps: document.getElementById('fps-display')
};

// Params
const PARAMS = {
    speed: 1.0,
    synergy: 1.0,
    viscosity: 0.90,
    gravity: 1.0,
    foodLimit: 200,
    foodEnergy: 30,
    costMult: 1.0
};

// Listeners
document.getElementById('speed-slider').oninput = (e) => PARAMS.speed = parseFloat(e.target.value);
document.getElementById('synergy-slider').oninput = (e) => PARAMS.synergy = parseFloat(e.target.value);
document.getElementById('viscosity-slider').oninput = (e) => PARAMS.viscosity = parseFloat(e.target.value);
document.getElementById('gravity-slider').oninput = (e) => PARAMS.gravity = parseFloat(e.target.value);
document.getElementById('food-slider').oninput = (e) => PARAMS.foodLimit = parseInt(e.target.value);
document.getElementById('food-energy-slider').oninput = (e) => PARAMS.foodEnergy = parseInt(e.target.value);
document.getElementById('efficiency-slider').oninput = (e) => PARAMS.costMult = parseFloat(e.target.value);

document.getElementById('btn-reset').onclick = init;
let paused = false;
document.getElementById('btn-pause').onclick = () => paused = !paused;

// Help Modal
const modal = document.getElementById('help-modal');
document.getElementById('btn-help').onclick = () => modal.classList.add('show');
document.getElementById('close-help').onclick = () => modal.classList.remove('show');
window.onclick = (e) => { if (e.target === modal) modal.classList.remove('show'); };

// Simulation State
let width, height;
let organisms = [];
let food = [];
let spatialHash;

function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;
    spatialHash = new SpatialHash(width, height, 60); // 60px grid cells
}
window.addEventListener('resize', resize);


function init() {
    organisms = [];
    food = [];
    resize();

    // Seed
    for(let i=0; i<250; i++) {
        spawnSingleCell();
    }
    
    // Food
    for(let i=0; i<300; i++) {
        food.push(new Vector(Math.random()*width, Math.random()*height));
    }
}

function spawnSingleCell() {
    const x = Math.random() * width;
    const y = Math.random() * height;
    
    let r = Math.random();
    let type = TYPES.STRUCTURAL;
    if (r < 0.30) type = TYPES.LIPID;
    else if (r < 0.50) type = TYPES.MOVER;
    else if (r < 0.65) type = TYPES.GENERATOR;
    else if (r < 0.75) type = TYPES.FEEDER;
    else if (r < 0.85) type = TYPES.NEURON;
    else if (r < 0.95) type = TYPES.PREDATOR;

    let c = new Cell(x, y, type);
    let org = new Organism();
    org.addCell(c);
    organisms.push(org);
}


// --- The World Manager Interface for Organisms ---
const WorldInterface = {
    get synergyMult() { return PARAMS.synergy; },
    get costMult() { return PARAMS.costMult; },
    
    findNearestEntity: (pos, range, filterFn) => {
        // Use Spatial Hash for optimization
        let rangeCells = Math.ceil(range / spatialHash.cellSize);
        let startCol = Math.floor(pos.x / spatialHash.cellSize);
        let startRow = Math.floor(pos.y / spatialHash.cellSize);

        let best = null;
        let minDist = range;

        for(let i = -rangeCells; i <= rangeCells; i++) {
            for(let j = -rangeCells; j <= rangeCells; j++) {
                let key = `${startCol+i},${startRow+j}`;
                if(spatialHash.grid.has(key)) {
                    for(let c of spatialHash.grid.get(key)) {
                        if(filterFn(c)) {
                            let d = Vector.dist(pos, c.pos);
                            if(d < minDist) {
                                minDist = d;
                                best = c;
                            }
                        }
                    }
                }
            }
        }
        return best;
    },

    findNearestFood: (pos, range) => {
        let best = null;
        let minDist = range;
        for(let f of food) {
            let d = Vector.dist(pos, f);
            if(d < minDist) {
                minDist = d;
                best = f;
            }
        }
        return best;
    }
};


function update(dt) {
    if (paused) return;

    spatialHash.clear();

    // 1. Update Organisms (Logic & Physics Prep)
    let deadOrgs = [];
    let newOrgs = [];

    for (let org of organisms) {
        if (org.isDead) { deadOrgs.push(org); continue; }

        org.update(dt, WorldInterface);

        // Update physics of all cells in org
        for (let c of org.cells) {
            c.updatePhysics(PARAMS.viscosity);
            
            // Wall bounds
            if (c.pos.x < c.radius) { c.pos.x = c.radius; c.vel.x *= -1; }
            if (c.pos.x > width-c.radius) { c.pos.x = width-c.radius; c.vel.x *= -1; }
            if (c.pos.y < c.radius) { c.pos.y = c.radius; c.vel.y *= -1; }
            if (c.pos.y > height-c.radius) { c.pos.y = height-c.radius; c.vel.y *= -1; }

            spatialHash.insert(c);
        }
    }

    // 2. Collision & Interactions (Spatial Hashed)
    for (let org of organisms) {
        for (let c of org.cells) {
            let neighbors = spatialHash.query(c);
            
            for (let other of neighbors) {
                let dist = Vector.dist(c.pos, other.pos);
                let minDist = c.radius + other.radius;

                if (dist < minDist) {
                    // Resolve Overlap
                    let overlap = minDist - dist;
                    let force = Vector.sub(c.pos, other.pos).normalize().mult(overlap * 0.4);
                    c.applyForce(force);
                    other.applyForce(force.mult(-1));

                    // Friend or Foe?
                    let sameOrg = (c.organism === other.organism);

                    // BONDING
                    if (!sameOrg && c.canBond(other) && other.canBond(c)) {
                        // Merge!
                        let master = c.organism.energy > other.organism.energy ? c.organism : other.organism;
                        let slave = master === c.organism ? other.organism : c.organism;
                        
                        // Create physical bond
                        c.bonds.push(other);
                        other.bonds.push(c);
                        
                        // Merge Logic
                        master.merge(slave);
                        sameOrg = true;
                    }

                    // COMBAT
                    if (!sameOrg) {
                         if (c.type === TYPES.PREDATOR && other.type !== TYPES.PREDATOR) {
                             let attackerOrg = c.organism;
                             let defenderOrg = other.organism;
                             
                             let predDiff = attackerOrg.predatorCount - defenderOrg.predatorCount;
                             
                             // Devour Logic (Pack Advantage)
                             if (attackerOrg.cells.length > 1 && predDiff > 0) {
                                 // Overwhelming force
                                 let dmg = 20 * predDiff * PARAMS.synergy;
                                 
                                 // Check execution threshold
                                 if (defenderOrg.energy < dmg) {
                                     // Eat the whole thing
                                     attackerOrg.energy -= 10; // Digestion cost
                                     attackerOrg.merge(defenderOrg);
                                 } else {
                                     // Massive Bite
                                     defenderOrg.energy -= dmg;
                                     other.flash = 15;
                                     attackerOrg.energy += dmg * 0.4; 
                                     attackerOrg.energy -= 5; // High exertion
                                 }
                             } else {
                                 // Standard Nibble (Lone Wolf or Weak Pack)
                                 let dmg = 8 * PARAMS.synergy;
                                 if (other.type === TYPES.LIPID) dmg *= 2;
                                 
                                 defenderOrg.energy -= dmg; 
                                 other.flash = 10; 
                                 attackerOrg.energy += dmg * 0.5; 
                                 attackerOrg.energy -= 1; // Low exertion
                             }
                         }
                    }
                }
            }
        }
    }

    // 3. Spring Physics (Bonds)
    for (let org of organisms) {
        for (let c of org.cells) {
            for (let i = c.bonds.length-1; i>=0; i--) {
                let other = c.bonds[i];
                
                // Check if bond broke (distance)
                let dist = Vector.dist(c.pos, other.pos);
                let breakDist = c.radius + other.radius + 60;
                
                if (dist > breakDist || other.isDead) {
                     c.bonds.splice(i, 1);
                     // Trigger split check
                     let splitOrg = org.checkIntegrity();
                     if (splitOrg) newOrgs.push(splitOrg);
                     continue;
                }

                // Spring Force
                let ideal = c.radius + other.radius;
                if (c.type === TYPES.LIPID && other.type === TYPES.LIPID) ideal -= 2;
                
                let k = 0.1; // Spring constant
                let springForce = Vector.sub(other.pos, c.pos).normalize().mult((dist - ideal) * k);
                
                // Damping (Shock Absorber) - Critical for stability
                let relVel = Vector.sub(other.vel, c.vel);
                let damping = relVel.mult(0.1); // 0.1 damping factor
                
                // Fix: Use instance method .add() instead of static Vector.add()
                let totalForce = springForce.add(damping);

                c.applyForce(totalForce);
                other.applyForce(totalForce.mult(-1));
            }
        }
    }

    // 4. Food & Reproduction
    for (let org of organisms) {
        if (org.isDead || org.cells.length === 0) continue;
        
        // Eating
        if (org.hasFeeder || org.hasMover) { 
             for (let i = food.length-1; i>=0; i--) {
                 let f = food[i];
                 for(let c of org.cells) {
                     if (Vector.dist(c.pos, f) < c.radius + 5) {
                         let gain = PARAMS.foodEnergy;
                         if (c.type === TYPES.FEEDER) gain *= 1.5;
                         
                         org.energy += gain;
                         food.splice(i, 1);
                         break; 
                     }
                 }
             }
        }

        // Reproduction (Revised)
        // Lower cost and higher limit
        let reproCost = 100 + (org.cells.length * 15);
        if (org.energy > reproCost && org.cells.length < 40) { 
             org.energy -= 50; // Cost to birth
             
             let parent = org.cells[Math.floor(Math.random() * org.cells.length)];
             let type = parent.type; 
             // 5% chance of mutation
             if (Math.random() < 0.05) {
                 const allTypes = Object.values(TYPES);
                 type = allTypes[Math.floor(Math.random() * allTypes.length)];
             }
             
             let child = new Cell(parent.pos.x, parent.pos.y, type);
             let offset = new Vector(Math.random()-0.5, Math.random()-0.5).normalize().mult(parent.radius*2.5);
             child.pos.add(offset);
             
             if (parent.canBond(child)) {
                 parent.bonds.push(child);
                 child.bonds.push(parent);
                 org.addCell(child);
             } else {
                 let newOrg = new Organism();
                 newOrg.addCell(child);
                 newOrgs.push(newOrg);
             }
        }
    }

    // Cleanup Dead
    organisms = organisms.filter(o => !o.isDead);
    organisms.push(...newOrgs);

    // Replenish Food
    if (food.length < PARAMS.foodLimit) {
        food.push(new Vector(Math.random()*width, Math.random()*height));
    }
    
    // Update Stats
    uiStats.orgs.innerText = organisms.length;
    let cellTotal = 0;
    organisms.forEach(o => cellTotal += o.cells.length);
    uiStats.cells.innerText = cellTotal;
}

// Loop
let lastTime = 0;
function loop(timestamp) {
    const dt = timestamp - lastTime;
    lastTime = timestamp;
    
    uiStats.fps.innerText = Math.round(1000/dt);
    
    let steps = PARAMS.speed > 2 ? 2 : 1;
    for(let s=0; s<steps; s++) update(dt);
    
    draw();
    requestAnimationFrame(loop);
}

function draw() {
    ctx.fillStyle = '#050508';
    ctx.fillRect(0, 0, width, height);
    
    // Draw Food
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for(let f of food) {
        ctx.beginPath();
        ctx.rect(f.x, f.y, 2, 2);
        ctx.fill();
    }

    // Draw Organisms
    for(let o of organisms) {
        for(let c of o.cells) {
            c.draw(ctx);
        }
    }
}

resize();
init();
requestAnimationFrame(loop);
