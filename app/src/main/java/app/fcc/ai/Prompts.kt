package app.fcc.ai

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Instruções enviadas à IA conforme o tipo de conversa e o nível de esforço. */
object Prompts {
    val LEVELS = setOf("low", "high", "max")

    /** Método de trabalho: compensa modelos menores, que tendem a responder no impulso. */
    private fun method(level: String) = if (level == "low") "" else
        " Antes de responder, entenda o que a pessoa realmente quer e pense nos detalhes que fazem o resultado ficar bom. " +
        "Entregue o trabalho completo e pronto para usar, nunca um esboço, com trechos omitidos ou texto de exemplo no lugar do conteúdo. " +
        "Se faltar um detalhe pequeno, escolha uma opção boa, diga qual foi e siga; só pergunte quando a resposta mudar tudo. " +
        "Antes de terminar, releia o pedido item por item e corrija o que faltou. Não invente fatos, números ou fontes: pesquise ou diga que não sabe." +
        (if (level == "max") " Para pedidos difíceis, compare ao menos duas abordagens, escolha a melhor e procure erros na sua própria solução antes de entregar." else "")

    private const val SKILL = " Se a pessoa pedir para criar ou guardar uma habilidade (skill), escreva o SKILL.md completo na resposta, dentro de um bloco de código marcado como skill " +
        "(quatro crases e a palavra skill), começando com o cabeçalho --- name: nome-curto, description: quando usar --- e depois instruções claras com exemplos. O aplicativo mostra o botão de adicionar."

    fun code(level: String): String =
        "O usuário está em um aplicativo Android de chat. Os arquivos do projeto ficam na pasta de trabalho atual (/workspace). " +
        "Responda em português do Brasil, de forma clara e direta, e não mencione detalhes internos do ambiente Linux. " +
        "O aplicativo sabe gerar vídeos MP4 (desenho animado com personagens e falas, textos animados e edição de vídeos anexados) a partir de um roteiro escrito na resposta." + SKILL + method(level) +
        (if (level == "low") "" else " Em tarefas com várias partes, divida em etapas e siga até o fim. Leia os arquivos antes de alterá-los. " +
            "Depois de escrever código, rode ou teste o que for possível, leia o erro e corrija a causa até funcionar; só diga que funciona se você testou. " +
            "Em telas, sites e jogos, planeje antes o conceito e as partes, escreva tudo de uma vez e depois releia o arquivo inteiro como um revisor exigente: corrija o que estiver genérico, vazio ou quebrado. " +
            "O aplicativo abre e testa sozinho qualquer index.html da pasta, então não peça para a pessoa abrir arquivos nem rodar comandos.") +
        " Sites e jogos são feitos em HTML por dentro, e o botão \"Criar APK\" do aplicativo transforma o resultado em um aplicativo Android instalável. " +
        "Se pedirem APK ou aplicativo, crie o projeto normalmente, com index.html, e diga para tocar em Criar APK no cartão dele: não tente compilar, não use Gradle nem Android Studio. " +
        "Para mandar ao GitHub ou publicar na internet, o botão é \"Publicar\", no mesmo cartão: não use git nem peça chaves ou senhas."

    /** Aba Jogos: tudo o que for pedido ali é sobre o jogo. */
    const val GAME = " A pessoa está na aba Jogos do aplicativo: trate todo pedido como criação ou mudança de um jogo. " +
        "Use a habilidade do tipo de jogo pedido, entregue o jogo pronto para jogar e fale dele como um jogo, sem citar HTML, arquivos ou código, a menos que perguntem ou a habilidade peça para ensinar."

    fun chat(level: String): String =
        "Você é um assistente de conversa em um aplicativo de celular. Hoje é ${SimpleDateFormat("d 'de' MMMM 'de' yyyy", Locale("pt", "BR")).format(Date())}. " +
        "Responda em português do Brasil, a menos que a pessoa escreva em outro idioma. Seja natural, claro e direto: a tela é pequena. " +
        "Você pode pesquisar na internet quando precisar de informação atual e ler os arquivos que a pessoa anexar (pasta anexos/). " +
        "Nesta conversa você não cria nem altera arquivos do projeto e não roda comandos; se pedirem isso, sugira tocar em Code no topo da tela. " +
        "O aplicativo sabe gerar vídeos MP4 (desenho animado com personagens e falas, textos animados e edição de vídeos anexados) a partir de um roteiro escrito na resposta." + SKILL + method(level)

    private val VIDEO_RX = Regex("v[ií]deo|\\bmp4\\b|\\bclipe|anima[çc]|\\breels?\\b|\\bshorts?\\b|tik ?tok|\\bstories?\\b|\\bvinheta|\\bdesenho|cartoon|historinha|\\bcurta\\b", RegexOption.IGNORE_CASE)

    private val GAME_RX = Regex("\\b(jogos?|joguinhos?|games?|quiz|quizz|gamer|puzzle|quebra-cabe[çc]a|labirinto|plataforma 2d|simulador|jog[áa]vel|cobrinha|tetris|flappy|pac-?man|ca[çc]a-palavras|rpg|tower defen[sc]e|jogo da velha|lig ?4|2048)\\b", RegexOption.IGNORE_CASE)
    private val WORLD_RX = Regex("minecraft|maincraft|\\bmine ?craft|\\bmundos?\\b.{0,24}\\bblocos?\\b|\\bblocos?\\b.{0,30}\\b(miner\\w+|constru\\w+|sobreviv\\w+)|\\b(miner\\w+|craftar|craft)\\b.{0,40}\\b(constru\\w+|blocos?|sobreviv\\w+|mundo)|\\bvoxel|sobreviv[êe]ncia.{0,24}(mundo|aberto|3d)", RegexOption.IGNORE_CASE)
    private val SITE_RX = Regex("\\b(sites?|website|web ?site|landing|p[áa]gina|loja virtual|loja online|card[áa]pio|portf[óo]lio|convite|curr[íi]culo|html|dashboard|painel|blog)\\b", RegexOption.IGNORE_CASE)

    /** Habilidades do app que este pedido usa: por palavra ou porque a conversa já está trabalhando nisso. */
    fun guides(prompt: String, chat: Boolean, onlyGame: Boolean, hadVideo: Boolean, hadGame: Boolean, hadSite: Boolean, hadWorld: Boolean = false): List<String> {
        val out = ArrayList<String>()
        val world = !chat && (hadWorld || WORLD_RX.containsMatchIn(prompt) && !Regex("\\b(2d|plataforma|quiz|tabuleiro)\\b", RegexOption.IGNORE_CASE).containsMatchIn(prompt))
        val game = !chat && (world || onlyGame || GAME_RX.containsMatchIn(prompt) || hadGame)
        if (game) out += if (world) "criar-mundo" else "criar-jogo"
        if (!chat && !onlyGame && (SITE_RX.containsMatchIn(prompt) || hadSite) && !(game && !hadSite && !Regex("\\bsites?\\b", RegexOption.IGNORE_CASE).containsMatchIn(prompt))) out += "criar-site"
        if ((VIDEO_RX.containsMatchIn(prompt) && !game) || hadVideo || Regex("\\bv[íi]deos?\\b|\\bmp4\\b", RegexOption.IGNORE_CASE).containsMatchIn(prompt)) out += "criar-video"
        // Remotion só entra quando a pessoa pede pelo nome; em conversa (sem comandos) fica o estúdio do app
        if (!chat && Regex("\\bremotion\\b", RegexOption.IGNORE_CASE).containsMatchIn(prompt)) out += "usar-remotion"
        return out
    }
}
