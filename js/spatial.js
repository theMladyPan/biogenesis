class SpatialHash {
    constructor(width, height, cellSize) {
        this.cellSize = cellSize;
        this.cols = Math.ceil(width / cellSize);
        this.rows = Math.ceil(height / cellSize);
        this.grid = new Map();
    }

    getKey(x, y) {
        const col = Math.floor(x / this.cellSize);
        const row = Math.floor(y / this.cellSize);
        return `${col},${row}`;
    }

    clear() {
        this.grid.clear();
    }

    insert(client) {
        const key = this.getKey(client.pos.x, client.pos.y);
        if (!this.grid.has(key)) {
            this.grid.set(key, []);
        }
        this.grid.get(key).push(client);
    }

    // Get clients in the same cell and 8 surrounding cells
    query(client) {
        const clients = [];
        const col = Math.floor(client.pos.x / this.cellSize);
        const row = Math.floor(client.pos.y / this.cellSize);

        for (let i = -1; i <= 1; i++) {
            for (let j = -1; j <= 1; j++) {
                const key = `${col + i},${row + j}`;
                if (this.grid.has(key)) {
                    const cellClients = this.grid.get(key);
                    for(let c of cellClients) {
                        if(c !== client) clients.push(c);
                    }
                }
            }
        }
        return clients;
    }
}