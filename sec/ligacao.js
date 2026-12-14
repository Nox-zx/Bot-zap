// Liga ao WhatsApp e volta a ligar quando cai
import makeWASocket, {
    useMultiFileAuthState, makeCacheableSignalKeyStore, DisconnectReason, Browsers
} from '@whiskeysockets/baileys'
import pino from 'pino'
import { numero, estado, registar, limitar } from './base.js'
import { tratar } from './mensagens.js'
import { usarSocket, enviadas, metas, enviar, metadadosDe } from './whatsapp.js'

const logger = pino({ level: 'error' })
const retentativas = new Map()
const msgRetryCounterCache = {
    get: (k) => retentativas.get(k),
    set: (k, v) => { retentativas.set(k, v); limitar(retentativas, 500) },
    del: (k) => { retentativas.delete(k) },
    flushAll: () => retentativas.clear()
}

let tentativas = 0

export async function ligar() {
    const { state, saveCreds } = await useMultiFileAuthState('sessao_auth')

    const sock = makeWASocket({
        auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
        logger,
        browser: Browsers.ubuntu('Chrome'),
        markOnlineOnConnect: false,
        emitOwnEvents: false, // o bot não volta a ler o que ele próprio envia
        msgRetryCounterCache,
        getMessage: async (key) => enviadas.get(key.id),
        cachedGroupMetadata: async (jid) => metas.get(jid)?.dados
    })

    usarSocket(sock)

    sock.ev.on('creds.update', saveCreds)

    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
        if (connection === 'open') {
            tentativas = 0
            console.log('Bot online (v2)')
        } else if (connection === 'close') {
            const codigo = lastDisconnect?.error?.output?.statusCode
            console.log('Ligação fechada, código:', codigo)
            if (codigo === DisconnectReason.loggedOut) {
                return console.log('❌ O WhatsApp terminou esta sessão. É preciso emparelhar de novo.')
            }
            const espera = codigo === DisconnectReason.connectionReplaced
                ? 60000
                : Math.min(2000 * 2 ** tentativas++, 60000)
            setTimeout(() => ligar().catch((erro) => registar('a religar', erro)), espera)
        }
    })

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return
        for (const msg of messages) {
            await tratar(msg).catch((erro) => registar('na mensagem', erro))
        }
    })

    sock.ev.on('groups.update', (lista) => lista.forEach((g) => metas.delete(g.id)))

    sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
        metas.delete(id)
        try {
            if (action !== 'add' || !estado.grupos[id]?.boasVindas) return
            const jids = participants.map((p) => (typeof p === 'string' ? p : p.id))
            const { subject } = await metadadosDe(id)
            await enviar(id, { text: `bem-vindo ao *${subject}* ${jids.map((j) => `@${numero(j)}`).join(' ')}`, mentions: jids })
        } catch (erro) {
            registar('nas boas-vindas', erro)
        }
    })
}
