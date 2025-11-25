const TYPES = {
    MOVER: 'mover',         
    FEEDER: 'feeder',       
    PREDATOR: 'predator',   
    STRUCTURAL: 'structural', 
    GENERATOR: 'generator',  
    LIPID: 'lipid',
    NEURON: 'neuron'
};

const CONFIG = {
    [TYPES.MOVER]: { color: '#4facfe', radius: 4, mass: 1.0, maxBonds: 1 },
    [TYPES.FEEDER]: { color: '#43e97b', radius: 5, mass: 1.2, maxBonds: 2 },
    [TYPES.PREDATOR]: { color: '#fa709a', radius: 4, mass: 1.0, maxBonds: 1 },
    [TYPES.STRUCTURAL]: { color: '#607d8b', radius: 6, mass: 1.5, maxBonds: 6 },
    [TYPES.GENERATOR]: { color: '#f6d365', radius: 4, mass: 1.1, maxBonds: 2 },
    [TYPES.LIPID]: { color: '#e0e0e0', radius: 3, mass: 0.5, maxBonds: 2 }, // Light mass
    [TYPES.NEURON]: { color: '#FFD700', radius: 4, mass: 0.8, maxBonds: 3 }
};

class Cell {
    constructor(x, y, type) {
        this.pos = new Vector(x, y);
        this.vel = new Vector(Math.random()-0.5, Math.random()-0.5);
        this.acc = new Vector(0, 0);
        this.type = type;
        
        // Physics Props
        this.radius = CONFIG[type].radius + (Math.random() * 1.5 - 0.75);
        this.mass = CONFIG[type].mass;
        this.color = CONFIG[type].color;
        this.maxBonds = CONFIG[type].maxBonds;
        
        // State
        this.bonds = []; // Direct references to connected cells
        this.organism = null; // Reference to parent organism
        this.health = 100;
        this.isDead = false;
        
        // Visuals
        this.flash = 0; // For visualizing neuron activity/damage
    }

    applyForce(f) {
        // F = ma -> a = F/m
        this.acc.add(f.clone().div(this.mass));
    }

    updatePhysics(friction) {
        this.vel.add(this.acc);
        this.vel.mult(friction);
        this.pos.add(this.vel);
        this.acc.mult(0);
        
        if(this.flash > 0) this.flash--;
    }

    // The core logic for bonding compatibility
    canBond(other) {
        if (this.bonds.includes(other)) return false;
        if (this.bonds.length >= this.maxBonds) return false;
        if (other.bonds.length >= other.maxBonds) return false;

        // Rules
        // 1. Structure bonds with Structure
        if (this.type === TYPES.STRUCTURAL && other.type === TYPES.STRUCTURAL) return true;
        
        // 2. Lipid is the universal glue
        if (this.type === TYPES.LIPID || other.type === TYPES.LIPID) return true;
        
        // 3. Structure is the chassis
        if (this.type === TYPES.STRUCTURAL || other.type === TYPES.STRUCTURAL) return true;

        // 4. Neuron Connectors
        if (this.type === TYPES.NEURON || other.type === TYPES.NEURON) return true;

        return false;
    }

    draw(ctx) {
        // Draw Bonds
        if (this.bonds.length > 0) {
            ctx.strokeStyle = 'rgba(255,255,255,0.15)';
            ctx.lineWidth = 1;
            for(let other of this.bonds) {
                // Optimization: Only draw if index is lower to avoid double draw
                // Actually, simple check is if x < x
                if (this.pos.x < other.pos.x) {
                    ctx.beginPath();
                    ctx.moveTo(this.pos.x, this.pos.y);
                    ctx.lineTo(other.pos.x, other.pos.y);
                    ctx.stroke();
                }
            }
        }

        ctx.beginPath();
        ctx.arc(this.pos.x, this.pos.y, this.radius, 0, Math.PI * 2);
        
        // Energy Viz (managed by organism)
        let energyRatio = this.organism ? this.organism.energy / this.organism.maxEnergy : 0;
        let alpha = 0.3 + (energyRatio * 0.7);
        
        ctx.fillStyle = this.color;
        ctx.globalAlpha = alpha;
        
        if (this.type === TYPES.LIPID) {
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1;
            ctx.stroke();
        } else {
            ctx.fill();
        }
        
        // Flash overlay (Damage or Action)
        if (this.flash > 0) {
            ctx.fillStyle = `rgba(255,255,255,${this.flash/10})`;
            ctx.fill();
        }

        ctx.globalAlpha = 1.0;
        ctx.closePath();
    }
}
