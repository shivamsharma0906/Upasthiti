# Machine Learning — Classification Trees, SVM & Ensemble Methods

**Institution:** Apex Institute of Technology (Kolkata)  
**Subject:** Machine Learning (`IT704`)  
**Unit:** Unit 3 | **Semester:** 7th Semester  
**Prepared by:** Prof. Aishwarya Hegde  
**Published:** 2026-08-28

---

## 1. Core Concepts & Formal Definitions

- **Decision Trees:** Split features greedily maximizing Information Gain $IG = H(S) - \sum \frac{|S_v|}{|S|} H(S_v)$ or minimizing Gini impurity $1 - \sum p_k^2$.

- **Support Vector Machines (SVM):** Maximizes the functional margin $\frac{2}{\|w\|}$ between separating hyperplane and support vectors; kernel trick $K(x_i, x_j)$ maps nonlinear inputs into separable feature spaces.

- **Bagging vs Boosting:** Random Forests train parallel decorrelated trees via bootstrap sampling (reducing variance), whereas Gradient Boosting fits sequential weak learners on pseudo-residuals (reducing bias).

## 2. Worked Engineering Example

Consider applying core principles of **Machine Learning** (IT704) on an engineering dataset or system trace. First verify boundary constraints and invariants from Unit 3. Next evaluate time/space tradeoffs or analytical precision, and document assumptions clearly before reporting empirical results.

## 3. Practice & Viva Review Questions

1. Explain how the kernel trick enables nonlinear classification without explicit high-dimensional mapping.
2. Why is Stratified K-Fold important for imbalanced classification datasets?
