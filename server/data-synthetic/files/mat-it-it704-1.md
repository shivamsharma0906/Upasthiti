# Machine Learning — Linear & Logistic Regression

**Institution:** Apex Institute of Technology (Kolkata)  
**Subject:** Machine Learning (`IT704`)  
**Unit:** Unit 2 | **Semester:** 7th Semester  
**Prepared by:** Prof. Aishwarya Hegde  
**Published:** 2026-08-14

---

## 1. Core Concepts & Formal Definitions

- **Ordinary Least Squares (OLS):** Minimizes residual sum of squares $J(\theta) = \frac{1}{2m} \sum (h_\theta(x^{(i)}) - y^{(i)})^2$ via Gradient Descent or Normal Equations $\theta = (X^T X)^{-1} X^T y$.

- **Regularization:** Ridge ($L_2$: $\lambda \|\theta\|_2^2$) shrinks coefficients smoothly to curb multicollinearity; Lasso ($L_1$: $\lambda \|\theta\|_1$) induces sparse feature selection.

- **Logistic Regression:** Applies sigmoid $\sigma(z) = \frac{1}{1 + e^{-z}}$ and minimizes binary cross-entropy log-loss $-\frac{1}{m}\sum [y\log\hat{y} + (1-y)\log(1-\hat{y})]$.

- **Bias-Variance Tradeoff:** High bias leads to underfitting; high variance causes overfitting on noisy training samples.

## 2. Worked Engineering Example

Consider applying core principles of **Machine Learning** (IT704) on an engineering dataset or system trace. First verify boundary constraints and invariants from Unit 2. Next evaluate time/space tradeoffs or analytical precision, and document assumptions clearly before reporting empirical results.

## 3. Practice & Viva Review Questions

1. Why is cross-entropy loss used instead of MSE for logistic regression?
2. Compare L1 (Lasso) and L2 (Ridge) regularization geometrically.
