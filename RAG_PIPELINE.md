# RAG Pipeline Architecture & Engineering (`Upasthiti AI`)

## 1. Overview

Upasthiti AI uses an offline-capable, CPU-friendly **Hybrid Retrieval-Augmented Generation (RAG)** pipeline built to handle both semantic paraphrases and exact CS/engineering keywords (`FCFS`, `SSTF`, `ACID`, `CNN`, `Round Robin`).

## 2. Pipeline Stages (`ai-service/app/rag/`)

1. **Document Ingestion & Validation (`services/document_service.py`, `rag/pdf_loader.py`):**
   - Accepts `.pdf`, `.txt`, `.docx`, `.md` up to `MAX_UPLOAD_MB` (default `10 MB`).
   - Extracts text locally using `pypdf` (preserving exact 1-based page numbers for PDFs and `Page N` markers in Markdown) and `python-docx`. Never fabricates page numbers for unpaginated formats.
   - Deduplicates uploads per owner using `SHA-256` content hashing.
2. **Text Cleaning (`rag/text_cleaner.py`):**
   - Normalizes whitespace, removes repeated header/footer boilerplate across pages, and defends against embedded prompt injection strings in untrusted documents.
3. **Token-Bounded Overlapping Chunking (`rag/chunking.py`):**
   - Splits extracted text using `CHUNK_SIZE=800` characters and `CHUNK_OVERLAP=150` characters while capping chunks safely within the `paraphrase-multilingual-MiniLM-L12-v2` wordpiece sequence limit.
4. **Local Multilingual Embeddings (`rag/embeddings.py`):**
   - Lazy-loads `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` once in memory (`384`-dimensional vectors).
   - L2-normalizes vectors so FAISS inner product (`IndexFlatIP`) equals exact cosine similarity.
   - Supports English, Hindi, and Hinglish queries in a unified embedding space.
5. **Persistent Vector Store (`rag/vector_store.py`):**
   - Stores dense vectors in `ai-service/data/vector_indexes/index.faiss`.
   - Stores document and chunk metadata in JSON (`documents.json`, `chunks.json`)—never uses unsafe `pickle` deserialization.
   - Enforces owner/role/department access control **before** ranking candidate chunks.
   - Deleting a document removes its metadata and rebuilds the FAISS index cleanly.
6. **Hybrid Retrieval (`rag/retriever.py`):**
   - **Dense Semantic:** Cosine similarity over accessible chunks via FAISS `IndexFlatIP`.
   - **Sparse Keyword:** Technical tokenizer (`tokenize_technical`) + `BM25Okapi` scoring preserving acronyms/hyphenated terms.
   - **Reciprocal Rank Fusion (RRF):** Fuses semantic rank $r_{\text{sem}}$ and lexical rank $r_{\text{bm25}}$ via $\sum \frac{1}{60 + r_i}$.
7. **Reranking & Deduplication (`rag/reranker.py`):**
   - Deduplicates near-identical chunks across adjacent overlaps and boosts chunks matching technical query tokens.
8. **Confidence Abstention Gate & Citation Builder (`rag/pipeline.py`, `rag/citation_builder.py`):**
   - Checks semantic similarity floor, BM25 floor, and token overlap.
   - If insufficient evidence exists, deterministically returns:
     `"I could not find enough information in the selected documents to answer this confidently."`
   - Only creates clickable `CitationItem` cards for chunks actually retrieved and passed to generation.
