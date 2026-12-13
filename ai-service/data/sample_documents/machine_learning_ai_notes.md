# Machine Learning & Artificial Intelligence — Optimization & Deep Learning

Page 1

## 1. Gradient Descent & Backpropagation
Training parametric machine learning models minimizes a loss function `L(theta)` with respect to weights `theta`:
- **Gradient Descent:** Iteratively updates weights opposite to the gradient: `theta := theta - eta * grad_theta L(theta)`, where `eta` is the learning rate. Variants include Batch GD, Stochastic GD (SGD), and Mini-Batch GD with Momentum / Adam.
- **Backpropagation:** Applies the **chain rule of calculus** backwards from output loss through hidden layers to compute exact partial derivatives `dL/dW` efficiently in one forward and one backward pass.

Page 2

## 2. Convolutional Neural Networks (CNNs)
**Convolutional Neural Networks (CNNs)** excel at spatial and visual pattern recognition using parameter sharing and local receptive fields:
- **Convolutional Layer:** Slides learnable filter kernels across height and width to produce translation-equivariant feature maps.
- **Activation (ReLU):** `max(0, x)` introduces non-linearity while avoiding saturating positive gradients.
- **Pooling Layer:** Downsamples spatial dimensions (Max Pooling / Average Pooling) to reduce compute and build local translation invariance.

Page 3

## 3. Bias-Variance Tradeoff & Search Algorithms in AI
In supervised learning, overly simple models suffer **high bias (underfitting)** while overly complex unregularized models exhibit **high variance (overfitting)** — mitigated via L1/L2 regularization, cross-validation, and dropout.
In classical AI search, **A* search** uses evaluation `f(n) = g(n) + h(n)` combining path cost `g(n)` and an admissible heuristic `h(n)` to guarantee optimal shortest paths when `h(n)` never overestimates true goal distance.
