# Paciente Virtual Clínico — Treinamento Diagnóstico com Grafo de Conhecimento (MC896 · Projeto 3)

Aplicação web local (**React + Vite + Tailwind CSS** no frontend e **FastAPI** no backend) para simulação de consultas médicas de anamnese, solicitação de exames e raciocínio diagnóstico baseada diretamente nos **grafos de conhecimento clínico** extraídos do corpus **MultiCaRe** nas Etapas 2 e 3 da disciplina MC896.

## Diferenciais da Arquitetura

Diferentemente de um chatbot médico genérico baseado apenas em prompt livre, nesta aplicação **o grafo de conhecimento atua como base factual e motor de estado da simulação**:

1. **Controle rigoroso contra alucinações (`session.py` + `llm.py`):** O paciente virtual (`gemini-3.5-flash-lite`, `temperature=0.0`) recebe exclusivamente os nós atualmente visíveis na sessão (`visible_nodes`) e tem seus trechos de evidência higienizados para jamais vazar diagnósticos ou condutas finais.
2. **Separação temporal e funcional por fases e tipos (`graph_loader.py`):**
   - **Visíveis desde o início (`initial`):** Queixas e sintomas iniciais (`APRESENTACAO` / `ANTECEDENTE`).
   - **Ocultos sob demanda (`exam`):** Exames físicos, laboratoriais, de imagem e histopatológicos (`Exam`), liberados apenas quando solicitados pelo estudante (com *matching* bilíngue PT/EN por substring normalizada, dicionário clínico e *fallback* via `gemini-3.5-flash-lite`).
   - **Ocultos até o fechamento (`diagnosis` e `treatment`):** Condições diagnósticas e tratamentos do caso, revelados apenas na tela do grafo.
3. **Integração direta com a Etapa 3:** Unifica em memória o grafo base `project2/outputs/full/v3/` com:
   - Fases temporais classificadas pelo LLM (`project3/data/interim/fases/fases_com_llm.csv`, marcadas com `phase_source = "llm"`).
   - Relações clínicas `INDICATES` e `TREATS` validadas na Etapa 3 (`project3/data/interim/relations/relacoes_com_llm.csv`).
   - Entidades clínicas extraídas por BiomedBERT e LLM (`project3/outputs/evaluation/entities/`), preservando `entity_source` (`"lexicon"`, `"bert"`, `"llm"`).
4. **Grafo do caso (`DebriefingGraph.jsx`):** O botão "Ver Grafo do Caso" lista as condições e os tratamentos do caso e renderiza o subgrafo interativo completo em `react-force-graph-2d`, destacando fatos investigados vs. omitidos e exibindo a proveniência (`phase_source` e `entity_source`) de cada nó. Não usa o LLM.

---

## Pré-requisitos

- **Python** 3.10+
- **Node.js** 18+ e **npm**
- Chave gratuita da API do Gemini obtida no [Google AI Studio](https://aistudio.google.com/)

---

## Passo a Passo de Instalação e Execução Local

### 1. Configurar e iniciar o Backend (FastAPI — porta `8000`)

Abra um terminal na pasta do backend:

```bash
cd project3/src/app/backend
```

Crie e ative um ambiente virtual Python (opcional, porém recomendado) e instale as dependências:

```bash
python -m venv .venv
# Windows (PowerShell):
.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
```

Configure sua chave da API do Gemini copiando o arquivo `.env.example` para `.env` (**nunca** versione o arquivo `.env`):

```bash
# Windows (PowerShell):
Copy-Item .env.example .env
# Linux / macOS:
# cp .env.example .env
```

Edite `project3/src/app/backend/.env` e substitua pelo valor real da sua chave:

```env
GEMINI_API_KEY=AIzaSy...
```

Inicie o servidor FastAPI na porta `8000`:

```bash
uvicorn main:app --reload --port 8000
# Ou, caso o diretório Scripts do Python/Anaconda não esteja no PATH do Windows:
# python -m uvicorn main:app --reload --port 8000
```

- Documentação interativa (Swagger): `http://localhost:8000/docs`
- Verificação de saúde e contagem de casos: `http://localhost:8000/health`

---

### 2. Instalar e iniciar o Frontend (React + Vite — porta `5173`)

Em **outro terminal**, acesse a pasta do frontend:

```bash
cd project3/src/app/frontend
npm install
npm run dev
```

Abra no navegador:

```text
http://localhost:5173
```

---

## Fluxo de Uso na Aplicação

1. **Seleção de Caso (`CaseSelector`):** Escolha um prontuário específico (com filtros para casos completos e casos enriquecidos na Etapa 3) ou clique em **Iniciar Caso Aleatório**.
2. **Consultório Virtual (`ConsultationRoom` + `ExamPanel`):**
   - Converse em português com o paciente virtual para explorar a história clínica.
   - No painel lateral **Prontuário em Construção**, solicite exames em português ou inglês (ex.: `exame físico`, `hemograma`, `tomografia`, `ECG`, `biópsia`).
   - Clique em **Ver Grafo do Caso** quando quiser ver o grafo.
3. **Grafo do Caso (`DebriefingGraph`):**
   - Confira as condições e os tratamentos do caso (o gabarito, oculto durante a conversa).
   - Use **Voltar à Conversa** para continuar a consulta; a conversa é mantida.
   - Explore o subgrafo interativo do caso passando o mouse ou clicando nos nós para inspecionar `type`, `phase`, `phase_source` (`llm`, `rules`, `lexicon`), `entity_source` (`lexicon`, `bert`, `llm`) e a frase original de evidência.

---

## Endpoints da API (`main.py`)

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/health` | Status do servidor, modelo configurado (`gemini-3.5-flash-lite`, `temp=0.0`) e total de casos carregados |
| `GET` | `/cases` | Lista casos clínicos jogáveis ordenados por completude e enriquecimento da Etapa 3 |
| `POST` | `/sessions` | Inicia uma sessão (`{ "case_id": "..." }`) e retorna `session_id` + `initial_facts` |
| `POST` | `/sessions/{session_id}/chat` | Envia pergunta ao paciente virtual restrito aos `visible_nodes` |
| `POST` | `/sessions/{session_id}/exams` | Solicita exame complementar (`{ "exam_query": "..." }`) e revela nós correspondentes |
| `GET` | `/sessions/{session_id}/graph` | Retorna o subgrafo completo do caso, com os nós investigados na sessão marcados (sem chamar o LLM) |

---

## Publicação (GitHub Pages + Render)

- **Backend** no [Render](https://render.com), plano gratuito, configurado em [`render.yaml`](../../../render.yaml) na raiz do repositório. A chave fica na variável de ambiente `GEMINI_API_KEY`, cadastrada no painel do Render. `MAX_CHAT_PER_SESSION` (padrão 30) limita as mensagens por consulta, para proteger a cota gratuita do Gemini. O servidor dorme após 15 minutos sem uso e leva cerca de 1 minuto para acordar.
- **Frontend** no GitHub Pages, em `project3/app/`. Para gerar de novo depois de mudar o frontend:

  ```bash
  cd project3/src/app/frontend
  npm run build:pages
  ```

  A URL do backend vem de [`frontend/.env.pages`](frontend/.env.pages). O CORS do backend já aceita `https://lucasboaro.github.io`; outras origens entram em `ALLOWED_ORIGINS`.
