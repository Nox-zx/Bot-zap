// Arranque do bot
import { cpSync, existsSync } from 'node:fs'
import { registar } from './src/base.js'
import { ligar } from './src/ligacao.js'

// Um erro isolado nunca derruba o bot
process.on('unhandledRejection', (erro) => registar('não tratado', erro))
process.on('uncaughtException', (erro) => registar('não apanhado', erro))

// Cópia única da sessão antes de a versão nova lhe tocar
if (existsSync('sessao_auth') && !existsSync('copia_sessao_auth')) {
    cpSync('sessao_auth', 'copia_sessao_auth', { recursive: true })
    console.log('Cópia da sessão criada em copia_sessao_auth')
}

ligar().catch((erro) => registar('a arrancar', erro))
