"""Resume NLP model written from scratch (no LLM, no ML library).

Pipeline:
    text -> preprocess (tokenize, stop words, stemming)
         -> section segmentation (Naive Bayes heading + line classifiers)
         -> skill extraction (n-gram lexicon matching)
         -> role prediction (Naive Bayes) + similarity (TF-IDF cosine)
"""
