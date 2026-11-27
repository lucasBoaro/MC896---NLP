# Como executar

Os experimentos da etapa 3 estão em notebooks do Google Colab, na pasta [`pipelines/notebooks/`](../pipelines/notebooks/). Eles leem os dados direto deste repositório no GitHub, então não é preciso baixar nada antes.

| Notebook | O que faz | Precisa de chave? | Tempo |
|---|---|---|---|
| [`fases_llm_gemini.ipynb`](../pipelines/notebooks/fases_llm_gemini.ipynb) | classifica a fase dos 108 eventos anotados com o Gemini | sim | ~10 min |
| [`fases_embeddings.ipynb`](../pipelines/notebooks/fases_embeddings.ipynb) | classificador de fases com embeddings de frase (MiniLM e PubMedBERT) | não | ~2 min com GPU |
| [`relacoes_llm_gemini.ipynb`](../pipelines/notebooks/relacoes_llm_gemini.ipynb) | decide os 97 pares de relação rotulados com o Gemini | sim | ~10 min |

## Chave do Gemini

1. Crie uma chave gratuita em [aistudio.google.com](https://aistudio.google.com) ("Get API key").
2. No Colab, abra o ícone de chave (Secrets) na barra lateral, crie o secret `GEMINI_API_KEY` com a chave e ative "Acesso ao notebook".
3. Nunca coloque a chave no código nem no repositório.

Modelo usado em todos os notebooks: `gemini-3.5-flash-lite`, temperatura 0. As respostas obtidas estão salvas em `data/interim/`, então as tabelas podem ser refeitas sem chamar o modelo de novo.

## Dependências

Ver [`requirements.txt`](../requirements.txt). No Colab, a primeira célula de cada notebook instala o que falta.
