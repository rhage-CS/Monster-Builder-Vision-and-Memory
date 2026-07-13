import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { WebSocketServer } from 'ws';
import * as z from 'zod';
import fs from 'fs';

// --- Eye styles that actually exist in the assets folder ---
const EYE_STYLES = [
    'angry_blue', 'angry_green', 'angry_red',
    'blue', 'yellow', 'red',
    'closed_feminine', 'closed_happy',
    'cute_dark', 'cute_light',
    'dead',
    'human', 'human_blue', 'human_green', 'human_red',
    'psycho_dark', 'psycho_light',
];

// --- Long-term memory: design lessons persisted to disk ---
const NOTES_FILE = 'design_notes.json';

function loadNotes() {
    if (!fs.existsSync(NOTES_FILE)) {
        return [];
    }
    const text = fs.readFileSync(NOTES_FILE, 'utf8');
    return JSON.parse(text);
}

// --- Shared optional style parameters, available on every part-placing tool ---
const styleFields = {
    tint: z.string().optional().describe('Hex color tint like "#8833ff". Recolors the part. Very dark tints can wash out against the background.'),
    scale: z.number().optional().describe('Uniform size multiplier. 1 = default, 2 = double size, 0.5 = half size.'),
    scaleX: z.number().optional().describe('Horizontal size multiplier only. Use with scaleY for non-uniform stretching (e.g. scaleX 0.6 + scaleY 1.6 = tall and thin).'),
    scaleY: z.number().optional().describe('Vertical size multiplier only. E.g. scaleY 1.6 makes a long body.'),
    angle: z.number().optional().describe('Rotation in degrees. Mirrored parts rotate symmetrically.'),
    dx: z.number().optional().describe('Horizontal nudge in pixels from the default attachment point. Positive = right.'),
    dy: z.number().optional().describe('Vertical nudge in pixels from the default attachment point. Positive = down.'),
};

const STYLE_NOTE = ' Supports optional styling: tint (hex color), scale / scaleX / scaleY (sizing), angle (rotation in degrees), and dx / dy (positional nudges in pixels).';

// Create the server
const server = new McpServer({
    name: 'phaser-monster-tools',
    version: '1.0.0',
});

// --- WebSocket bridge to the Phaser game ---
const wss = new WebSocketServer({ port: 8081 });
let gameSocket = null;          // the currently connected game, if any
const pending = new Map();      // message id -> resolve function
let nextId = 1;
let shotCount = 0;

wss.on('connection', (ws) => {
    console.error('[bridge] Phaser game connected');
    gameSocket = ws;

    ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        // Find the promise waiting for this reply, and resolve it
        const resolve = pending.get(msg.id);
        if (resolve) {
            resolve(msg);
            pending.delete(msg.id);
        }
    });

    ws.on('close', () => {
        console.error('[bridge] game disconnected');
        if (gameSocket === ws) gameSocket = null;
    });
});

// Send a command to the game and wait for its reply
function sendToGame(command, params = {}) {
    return new Promise((resolve, reject) => {
        if (!gameSocket) {
            reject(new Error('No game connected. Is the game page open in your browser?'));
            return;
        }
        const id = nextId++;
        pending.set(id, resolve);
        gameSocket.send(JSON.stringify({ id, command, params }));

        // Don't wait forever
        setTimeout(() => {
            if (pending.delete(id)) {
                reject(new Error('Game did not respond within 5 seconds.'));
            }
        }, 5000);
    });
}

// --- Register tools

server.registerTool(
    'create_body',
    {
        description: 'Create the monster body. Must be called before adding any other parts. Replaces any existing monster.' + STYLE_NOTE,
        inputSchema: z.object({
            color: z.enum(['blue', 'green', 'red', 'yellow', 'dark']).describe('Body color, dark=brown'),
            shape: z.enum(['A', 'B', 'C', 'D', 'E', 'F']).describe('Body shape variant: A=round, B=tall, C=wide, D=blob, E=long body, F=long body with hair tufts'),
            ...styleFields,
        }),
    },
    async (args) => {
        try {
            const reply = await sendToGame('create_body', args);
            return { content: [{ type: 'text', text: reply.result }] };
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
        }
    }
);

server.registerTool(
    'add_eyes',
    {
        description: 'Add eyes to the monster. Requires a body first. Can add 1-3 eyes.' + STYLE_NOTE,
        inputSchema: z.object({
            style: z.enum(EYE_STYLES).describe('Eye style variant. Includes angry (blue/green/red), psycho (dark/light), cute (dark/light), closed (feminine/happy), human variants, dead, and plain colors.'),
            count: z.number().int().min(1).max(3).optional().describe('Number of eyes (1-3, default 1)'),
            ...styleFields,
        }),
    },
    async (args) => {
        try {
            const reply = await sendToGame('add_eyes', args);
            return { content: [{ type: 'text', text: reply.result }] };
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
        }
    }
);

server.registerTool(
    'add_mouth',
    {
        description: 'Add a mouth to the monster. Requires a body first.' + STYLE_NOTE,
        inputSchema: z.object({
            style: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']).describe('Mouth style variant (A-J)'),
            ...styleFields,
        }),
    },
    async (args) => {
        try {
            const reply = await sendToGame('add_mouth', args);
            return { content: [{ type: 'text', text: reply.result }] };
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
        }
    }
);

server.registerTool(
    'add_arms',
    {
        description: 'Add a mirrored pair of arms to the monster. Requires a body first.' + STYLE_NOTE,
        inputSchema: z.object({
            color: z.enum(['blue', 'green', 'red', 'yellow', 'dark']).describe('Arm color'),
            pose: z.enum(['A', 'B', 'C', 'D', 'E']).describe('Arm pose variant'),
            ...styleFields,
        }),
    },
    async (args) => {
        try {
            const reply = await sendToGame('add_arms', args);
            return { content: [{ type: 'text', text: reply.result }] };
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
        }
    }
);

server.registerTool(
    'add_legs',
    {
        description: 'Add a mirrored pair of legs to the monster. Requires a body first.' + STYLE_NOTE,
        inputSchema: z.object({
            color: z.enum(['blue', 'green', 'red', 'yellow', 'dark']).describe('Leg color'),
            pose: z.enum(['A', 'B', 'C']).describe('Leg pose variant'),
            ...styleFields,
        }),
    },
    async (args) => {
        try {
            const reply = await sendToGame('add_legs', args);
            return { content: [{ type: 'text', text: reply.result }] };
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
        }
    }
);

server.registerTool(
    'add_antennas',
    {
        description: 'Add antennas to the monster. Requires a body first.' + STYLE_NOTE,
        inputSchema: z.object({
            color: z.enum(['blue', 'green', 'red', 'yellow', 'dark']).optional().describe('Antenna color (defaults to body color)'),
            size: z.enum(['small', 'large']).optional().describe('Antenna size (default small)'),
            count: z.number().int().min(1).max(3).optional().describe('Number of antennas (1-3, default 1)'),
            ...styleFields,
        }),
    },
    async (args) => {
        try {
            const reply = await sendToGame('add_antennas', args);
            return { content: [{ type: 'text', text: reply.result }] };
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
        }
    }
);

server.registerTool(
    'clear_monster',
    {
        description: 'Remove all monster parts and clear the stage.',
        inputSchema: z.object({}),
    },
    async () => {
        try {
            const reply = await sendToGame('clear_monster', {});
            return { content: [{ type: 'text', text: reply.result }] };
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
        }
    }
);

server.registerTool(
    'get_monster_state',
    {
        description: 'Get a JSON description of every part currently on the monster, including colors, shapes, and any styling applied. Use this to check what you have built.',
        inputSchema: z.object({}),
    },
    async () => {
        try {
            const reply = await sendToGame('get_monster_state', {});
            return { content: [{ type: 'text', text: reply.result }] };
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
        }
    }
);

server.registerTool(
    'build_monster',
    {
        description: 'Build a complete monster in one call. Takes a full specification and creates the body plus any listed parts at once. Faster than calling each part tool separately, but it replaces the whole monster, so use the individual part tools when you want to revise something already on screen.' + STYLE_NOTE,
        inputSchema: z.object({
            body: z.object({
                color: z.enum(['blue', 'green', 'red', 'yellow', 'dark']),
                shape: z.enum(['A', 'B', 'C', 'D', 'E', 'F']),
                ...styleFields,
            }).describe('The body specification (required)'),
            eyes: z.object({
                style: z.enum(EYE_STYLES),
                count: z.number().int().min(1).max(3).optional(),
                ...styleFields,
            }).optional().describe('Optional eyes specification'),
            mouth: z.object({
                style: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']),
                ...styleFields,
            }).optional().describe('Optional mouth specification'),
            arms: z.object({
                color: z.enum(['blue', 'green', 'red', 'yellow', 'dark']),
                pose: z.enum(['A', 'B', 'C', 'D', 'E']),
                ...styleFields,
            }).optional().describe('Optional arms specification'),
            legs: z.object({
                color: z.enum(['blue', 'green', 'red', 'yellow', 'dark']),
                pose: z.enum(['A', 'B', 'C']),
                ...styleFields,
            }).optional().describe('Optional legs specification'),
            antennas: z.object({
                color: z.enum(['blue', 'green', 'red', 'yellow', 'dark']).optional(),
                size: z.enum(['small', 'large']).optional(),
                count: z.number().int().min(1).max(3).optional(),
                ...styleFields,
            }).optional().describe('Optional antennas specification'),
        }),
    },
    async (args) => {
        try {
            const reply = await sendToGame('build_monster', args);
            return { content: [{ type: 'text', text: reply.result }] };
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
        }
    }
);

server.registerTool(
    'take_screenshot',
    {
        description: 'Capture an image of the current monster so you can see your work. Use this after building to evaluate the design.',
        inputSchema: z.object({}),
    },
    async () => {
        try {
            const reply = await sendToGame('take_screenshot');
            const b64 = reply.result;

            fs.mkdirSync('gallery', { recursive: true });
            fs.writeFileSync(`gallery/monster_${++shotCount}.png`,
                Buffer.from(b64, 'base64'));

            return {
                content: [{ type: 'image', data: b64, mimeType: 'image/png' }],
            };
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
        }
    }
);

server.registerTool(
    'remember',
    {
        description:
            'Store a design lesson you have learned, so future design sessions can benefit from it. ' +
            'Lessons should be specific and actionable, e.g. "tints below #444444 make parts hard to ' +
            'distinguish against the dark background" or "eyes at scale 2.5 or higher dominate the face and read as unsettling", ' +
            'not vague, e.g. "use good colors" or "make it look better". ' +
            'Include concrete parameter values (tints, scales, shapes, eye styles) whenever possible so the lesson can be acted on directly in a future design.',
        inputSchema: z.object({
            lesson: z.string().describe('The design lesson to store'),
        }),
    },
    async ({ lesson }) => {
        const notes = loadNotes();
        notes.push({
            timestamp: new Date().toISOString(),
            lesson: lesson,
        });
        fs.writeFileSync(NOTES_FILE, JSON.stringify(notes, null, 2));

        console.error(`[memory] stored lesson #${notes.length}`);
        return {
            content: [{ type: 'text', text: `Lesson stored. You now have ${notes.length} lessons.` }],
        };
    }
);

server.registerTool(
    'recall',
    {
        description:
            'Retrieve all design lessons you have stored in previous sessions. ' +
            'Call this before designing anything, so your accumulated design knowledge shapes the new monster.',
        inputSchema: z.object({}),
    },
    async () => {
        const notes = loadNotes();
        if (notes.length === 0) {
            return {
                content: [{ type: 'text', text: 'No design lessons stored yet.' }],
            };
        }
        const text = notes
            .map((n, i) => `${i + 1}. ${n.lesson}`)
            .join('\n');
        return {
            content: [{ type: 'text', text: `You have ${notes.length} stored design lessons:\n\n${text}` }],
        };
    }
);

// -- Start the server on stdio
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error('MCP server running — waiting for connections.');
}

main().catch((err) => {
    console.error('Fatal error:', err);
    process.exit(1);
});