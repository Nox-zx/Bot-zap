// Histórico e respostas da IA
import { estado, stats, registar, limitar } from './base.js'
import { perguntar } from './ia.js'
import { enviar } from './whatsapp.js'

const historicos = new Map() // conversa com a IA por chat
const filas = new Map()

export function lembrar(chat, role, text) {
    const h = historicos.get(chat) || []
    h.push({ role, parts: [{ text }] })
    while (h.length > 20 || (h.length && h[0].role !== 'user')) h.shift()
    historicos.set(chat, h)
    limitar(historicos, 200)
}

export function responderComIA({ chat, msg, dono, emGrupo, chamado }) {
    const tarefa = async () => {
        const historico = historicos.get(chat)
        if (!historico?.length || !estado.ia) return
        let instrucao = dono
            ? 'SISTEMA: a última mensagem é do Noah, o teu criador.'
            : 'SISTEMA: a última mensagem não é do Noah.'
        if (emGrupo) {
            instrucao += ' Estás num grupo; cada mensagem vem como "Nome: texto". Não escrevas nomes antes da resposta.'
            instrucao += chamado ? ' Chamaram-te: responde.' : ' Ninguém te chamou: se não tiveres nada útil a dizer, responde só [SILENCIO].'
        }
        let etapa = 'no Gemini'
        try {
            const texto = await perguntar(historico, instrucao)
            if (texto.includes('[SILENCIO]')) return
            etapa = 'a enviar no WhatsApp'
            await enviar(chat, { text: texto }, emGrupo ? { quoted: msg } : undefined)
            lembrar(chat, 'model', texto)
            stats.respostasIA++
        } catch (erro) {
            registar(etapa, erro)
        }
    }
    filas.set(chat, (filas.get(chat) || Promise.resolve()).then(tarefa))
}
