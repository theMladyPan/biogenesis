class Organism {
    constructor() {
        this.cells = [];
        this.energy = 100;
        this.maxEnergy = 100;
        this.age = 0;
        this.id = Math.random().toString(36).substr(2, 9);
        
        // Capabilities
        this.hasNeuron = false;
        this.hasMover = false;
        this.hasPredator = false;
        this.hasFeeder = false;
        this.isDead = false;
    }

    addCell(cell) {
        if (cell.organism === this) return;
        this.cells.push(cell);
        cell.organism = this;
        this.recalculateStats();
    }

    // Called when composition changes (merge/split/death)
    recalculateStats() {
        this.hasNeuron = false;
        this.hasMover = false;
        this.hasPredator = false;
        this.hasFeeder = false;
        this.predatorCount = 0;
        
        let baseCap = 100;
        let lipidBonus = 0;

        for(let c of this.cells) {
            if (c.type === TYPES.NEURON) this.hasNeuron = true;
            if (c.type === TYPES.MOVER) this.hasMover = true;
            if (c.type === TYPES.PREDATOR) {
                this.hasPredator = true;
                this.predatorCount++;
            }
            if (c.type === TYPES.FEEDER) this.hasFeeder = true;
            
            // Lipids act as Batteries
            if (c.type === TYPES.LIPID) lipidBonus += 150;
            if (c.type === TYPES.GENERATOR) lipidBonus += 50; // Generators also store some
        }
        
        this.maxEnergy = baseCap + lipidBonus;
        if (this.energy > this.maxEnergy) this.energy = this.maxEnergy;
    }

    // Merge another organism into this one
    merge(otherOrg) {
        if (otherOrg === this) return;
        
        // Transfer energy
        this.energy += otherOrg.energy;
        
        // Transfer cells
        for(let c of otherOrg.cells) {
            c.organism = this;
            this.cells.push(c);
        }
        
        this.recalculateStats();
        
        // Kill the shell
        otherOrg.cells = [];
        otherOrg.isDead = true;
    }

    update(dt, world) {
        // 1. Metabolism (Global)
        // Base cost per cell
        let cost = this.cells.length * 0.01;
        
        // Neuron active cost
        if (this.hasNeuron) cost += 0.05;
        
        // Apply Efficiency Slider
        cost *= world.costMult;

        this.energy -= cost;
        if (this.energy <= 0) {
            this.kill();
            return;
        }
        if (this.energy > this.maxEnergy) this.energy = this.maxEnergy;

        // 2. Brain (Decision Making)
        let driveVector = new Vector(0,0);
        let isHungry = (this.energy / this.maxEnergy) < 0.6;

        if (this.hasNeuron && this.hasMover) {
            // Smart Behavior
            let center = this.getCenter();
            let vision = 500 * world.synergyMult;
            
            if (isHungry) {
                // HUNT
                if (this.hasPredator) {
                    let prey = world.findNearestEntity(center, vision, (e) => {
                        return e.organism !== this && e.type !== TYPES.PREDATOR && e.type !== TYPES.STRUCTURAL;
                    });
                    if (prey) driveVector = Vector.sub(prey.pos, center).normalize().mult(0.5);
                }
                // FORAGE
                else if (this.hasFeeder && driveVector.mag() === 0) {
                    let food = world.findNearestFood(center, vision);
                    if (food) driveVector = Vector.sub(food, center).normalize().mult(0.4);
                }
            } 
            
            // EXPAND / MERGE (Satisfied)
            if (driveVector.mag() === 0) {
                let friend = world.findNearestEntity(center, vision, (e) => {
                    return e.organism !== this && e.type !== TYPES.PREDATOR;
                });
                if (friend) {
                     driveVector = Vector.sub(friend.pos, center).normalize().mult(0.3);
                } else {
                    // Wander
                    driveVector = new Vector(Math.random()-0.5, Math.random()-0.5).normalize().mult(0.2);
                }
            }

        } else if (this.hasMover) {
            // Dumb Behavior (No Brain)
            // Just random jitter or simplistic food tracking if very close
            if (this.hasFeeder && Math.random() < 0.1) {
                let center = this.getCenter();
                let food = world.findNearestFood(center, 80);
                if(food) driveVector = Vector.sub(food, center).normalize().mult(0.3);
            }
            
            if(driveVector.mag() === 0) {
                driveVector = new Vector(Math.random()-0.5, Math.random()-0.5).mult(0.1);
            }
        }

        // Apply Forces
        if (driveVector.mag() > 0) {
            // Energy cost for moving
            this.energy -= 0.05;
            driveVector.mult(world.synergyMult); // Synergy boosts speed
            
            // Apply to all Movers
            for(let c of this.cells) {
                if (c.type === TYPES.MOVER) {
                    c.applyForce(driveVector);
                }
            }
        }
    }

    getCenter() {
        let x=0, y=0;
        for(let c of this.cells) { x+=c.pos.x; y+=c.pos.y; }
        return new Vector(x/this.cells.length, y/this.cells.length);
    }

    kill() {
        this.isDead = true;
        for(let c of this.cells) c.isDead = true;
    }
    
    // Handle splitting if a bond breaks
    checkIntegrity() {
        if (this.cells.length <= 1) return;
        
        // Pick random start
        let start = this.cells[0];
        let visited = new Set([start]);
        let queue = [start];
        
        while(queue.length > 0) {
            let cur = queue.shift();
            for(let b of cur.bonds) {
                if (!visited.has(b) && b.organism === this) {
                    visited.add(b);
                    queue.push(b);
                }
            }
        }
        
        if (visited.size < this.cells.length) {
            // Split detected!
            // Create new organism for the unvisited part
            let newOrg = new Organism();
            let remaining = [];
            
            // Distribute energy proportionally to mass/count
            let ratio = (this.cells.length - visited.size) / this.cells.length;
            let energyTransfer = this.energy * ratio;
            this.energy -= energyTransfer;
            newOrg.energy = energyTransfer;

            for(let i = this.cells.length - 1; i >= 0; i--) {
                let c = this.cells[i];
                if (!visited.has(c)) {
                    this.cells.splice(i, 1); // Remove from old
                    newOrg.addCell(c); // Add to new
                }
            }
            
            this.recalculateStats();
            newOrg.recalculateStats();
            
            return newOrg; // Return new org to be added to world
        }
        return null;
    }
}
