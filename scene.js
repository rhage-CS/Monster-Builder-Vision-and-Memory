class MonsterScene extends Phaser.Scene {
    constructor() {
        super('MonsterScene');
        this.commandQueue = [];
        this.monster = {};       // holds references to current parts
        this.ws = null;
        this.connected = false;
    }

    preload() {
        const COLORS = PARTS.body.colors; // blue, green, red, yellow, dark

        // Bodies: body_{color}{shape}
        for (const color of PARTS.body.colors) {
            for (const shape of PARTS.body.shapes) {
                const key = `body_${color}${shape}`;
                this.load.image(key, `assets/${key}.png`);
            }
        }

        // Arms: arm_{color}{A-E}
        for (const color of COLORS) {
            for (const shape of PARTS.arm.shapes) {
                const key = `arm_${color}${shape}`;
                this.load.image(key, `assets/${key}.png`);
            }
        }

        // Legs: leg_{color}{A-C}
        for (const color of COLORS) {
            for (const shape of ['A', 'B', 'C']) {
                const key = `leg_${color}${shape}`;
                this.load.image(key, `assets/${key}.png`);
            }
        }

        // Eyes: exact filenames present in the assets folder
        const EYE_STYLES = [
            'angry_blue', 'angry_green', 'angry_red',
            'blue', 'yellow', 'red',
            'closed_feminine', 'closed_happy',
            'cute_dark', 'cute_light',
            'dead',
            'human', 'human_blue', 'human_green', 'human_red',
            'psycho_dark', 'psycho_light',
        ];
        for (const style of EYE_STYLES) {
            const key = `eye_${style}`;
            this.load.image(key, `assets/${key}.png`);
        }

        // Mouths: mouth{A-J}
        for (const s of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) {
            const key = `mouth${s}`;
            this.load.image(key, `assets/${key}.png`);
        }

        // Antennas: detail_{color}_antenna_{small|large}
        for (const color of COLORS) {
            for (const size of ['small', 'large']) {
                const key = `detail_${color}_antenna_${size}`;
                this.load.image(key, `assets/${key}.png`);
            }
        }
    }

    create() {
        this.statusText = this.add.text(10, 10, 'waiting for bridge connection...',
            { color: '#888', fontSize: '14px' });
        this.connectToBridge();
    }

    connectToBridge() {
        this.ws = new WebSocket('ws://localhost:8081');

        this.ws.onopen = () => {
            this.connected = true;
            this.statusText.setText('bridge connected');
            this.statusText.setColor('#6f6');
        };

        // IMPORTANT: this handler never touches game objects.
        // It only enqueues. update() applies changes on Phaser's schedule.
        this.ws.onmessage = (event) => {
            this.commandQueue.push(JSON.parse(event.data));
        };

        this.ws.onclose = () => {
            this.connected = false;
            this.statusText.setText('bridge disconnected — retrying...');
            this.statusText.setColor('#f66');
            setTimeout(() => this.connectToBridge(), 1000);
        };
        this.ws.onerror = () => { /* onclose fires next; retry happens there */ };
    }

    update() {
        // Handle tool requests coming from the MCP server
        while (this.commandQueue.length > 0) {
            const msg = this.commandQueue.shift();
            try {
                const result = this.executeCommand(msg.command, msg.params);
                if (result instanceof Promise) {
                    result.then((res) =>
                        this.ws.send(JSON.stringify({ id: msg.id, result: res })));
                } else {
                    this.ws.send(JSON.stringify({ id: msg.id, result }));
                }
            } catch (err) {
                this.ws.send(JSON.stringify({
                    id: msg.id,
                    result: `Error executing ${msg.command}: ${err.message}`,
                }));
            }
        }
    }

    clearMonster() {
        for (const part of Object.values(this.monster).flat()) {
            if (part && part.destroy) part.destroy();
        }
        this.monster = {};
    }

    // ============================================================
    // Applies the optional style params (tint, scale, angle, nudge)
    // to a part image. Pass mirrored=true for flipped left-side parts
    // so angles and horizontal nudges stay symmetric.
    // ============================================================
    applyStyle(image, params = {}, mirrored = false) {
        if (params.tint) {
            image.setTint(parseInt(params.tint.slice(1), 16));
        }
        if (params.scale !== undefined) {
            image.setScale(params.scale);
        }
        if (params.scaleX !== undefined || params.scaleY !== undefined) {
            image.setScale(params.scaleX ?? image.scaleX, params.scaleY ?? image.scaleY);
        }
        if (params.angle !== undefined) {
            image.setAngle(mirrored ? -params.angle : params.angle);
        }
        if (params.dx !== undefined) {
            image.x += mirrored ? -params.dx : params.dx;
        }
        if (params.dy !== undefined) {
            image.y += params.dy;
        }
        return image;
    }

    executeCommand(command, params) {
        switch (command) {

            case 'clear_monster': {
                this.clearMonster();
                this.monster.state = {};
                return 'Monster cleared. Stage is empty.';
            }

            case 'create_body': {
                this.clearMonster();
                this.monster.state = {};
                const key = `body_${params.color}${params.shape}`;
                this.monster.body = this.applyStyle(
                    this.add.image(CENTER_X, CENTER_Y, key).setDepth(0),
                    params
                );
                this.monster.state.body = { ...params };
                return `Created a ${params.color} type-${params.shape} body.`;
            }

            case 'add_arms': {
                if (!this.monster.body) return 'Error: no body exists yet. Call create_body first.';
                const key = `arm_${params.color}${params.pose}`;
                const off = PARTS.arm.offset;
                const right = this.applyStyle(
                    this.add.image(CENTER_X + off.x, CENTER_Y + off.y, key).setDepth(1),
                    params
                );
                const left = this.applyStyle(
                    this.add.image(CENTER_X - off.x, CENTER_Y + off.y, key).setFlipX(true).setDepth(1),
                    params,
                    true
                );
                this.monster.arms = [left, right];
                this.monster.state.arms = { ...params };
                return `Added a mirrored pair of ${params.color} type-${params.pose} arms.`;
            }

            case 'add_legs': {
                if (!this.monster.body) return 'Error: no body exists yet. Call create_body first.';
                const key = `leg_${params.color}${params.pose}`;
                const off = PARTS.leg.offset;
                const right = this.applyStyle(
                    this.add.image(CENTER_X + off.x, CENTER_Y + off.y, key).setDepth(1),
                    params
                );
                const left = this.applyStyle(
                    this.add.image(CENTER_X - off.x, CENTER_Y + off.y, key).setFlipX(true).setDepth(1),
                    params,
                    true
                );
                this.monster.legs = [left, right];
                this.monster.state.legs = { ...params };
                return `Added a mirrored pair of ${params.color} type-${params.pose} legs.`;
            }

            case 'add_eyes': {
                if (!this.monster.body) return 'Error: no body exists yet. Call create_body first.';
                const count = params.count ?? 1;
                const key = `eye_${params.style}`;
                const off = PARTS.eye.offset;
                const spacing = PARTS.eye.spacing;
                const startX = CENTER_X + off.x - ((count - 1) * spacing) / 2;
                const eyes = [];
                for (let i = 0; i < count; i++) {
                    eyes.push(this.applyStyle(
                        this.add.image(startX + i * spacing, CENTER_Y + off.y, key).setDepth(2),
                        params
                    ));
                }
                this.monster.eyes = eyes;
                this.monster.state.eyes = { ...params, count };
                return `Added ${count} ${params.style} eye(s).`;
            }

            case 'add_mouth': {
                if (!this.monster.body) return 'Error: no body exists yet. Call create_body first.';
                const key = `mouth${params.style}`;
                const off = PARTS.mouth.offset;
                this.monster.mouth = this.applyStyle(
                    this.add.image(CENTER_X + off.x, CENTER_Y + off.y, key).setDepth(2),
                    params
                );
                this.monster.state.mouth = { ...params };
                return `Added a type-${params.style} mouth.`;
            }

            case 'add_antennas': {
                if (!this.monster.body) return 'Error: no body exists yet. Call create_body first.';
                const count = params.count ?? 1;
                const color = params.color ?? this.monster.state.body?.color ?? 'blue';
                const size = params.size ?? 'small';
                const key = `detail_${color}_antenna_${size}`;
                const off = PARTS.antenna.offset;
                const spacing = PARTS.antenna.spacing;
                const startX = CENTER_X + off.x - ((count - 1) * spacing) / 2;
                const antennas = [];
                for (let i = 0; i < count; i++) {
                    antennas.push(this.applyStyle(
                        this.add.image(startX + i * spacing, CENTER_Y + off.y, key).setDepth(1),
                        params
                    ));
                }
                this.monster.antennas = antennas;
                this.monster.state.antennas = { ...params, count, color, size };
                return `Added ${count} ${color} ${size} antenna(s).`;
            }

            case 'get_monster_state': {
                return JSON.stringify(this.monster.state ?? {});
            }

            case 'take_screenshot': {
                return new Promise((resolve) => {
                    this.game.renderer.snapshot((image) => {
                        // image.src is "data:image/png;base64,AAAA..."
                        resolve(image.src.split(',')[1]);   // just the base64 part
                    });
                });
            }

            case 'build_monster': {
                this.executeCommand('create_body', params.body);
                const done = ['Built monster:'];
                if (params.eyes)     done.push(this.executeCommand('add_eyes', params.eyes));
                if (params.mouth)    done.push(this.executeCommand('add_mouth', params.mouth));
                if (params.arms)     done.push(this.executeCommand('add_arms', params.arms));
                if (params.legs)     done.push(this.executeCommand('add_legs', params.legs));
                if (params.antennas) done.push(this.executeCommand('add_antennas', params.antennas));
                return done.join(' ');
            }

            default:
                return `Error: unknown command "${command}".`;
        }
    }
}