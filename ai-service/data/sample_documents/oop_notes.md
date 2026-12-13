# Object-Oriented Programming (OOP) — Four Pillars & Design Principles

Page 1

## 1. Encapsulation, Inheritance, and Abstraction
- **Encapsulation:** Bundles internal state fields and behavior together inside a class while enforcing controlled visibility (`private`, `protected`, `public`), preventing arbitrary invariant corruption.
- **Inheritance:** Enables a derived subclass to inherit attributes and methods from a base superclass (`is-a` relationship), promoting hierarchical code reuse. Prefer composition (`has-a`) when inheritance introduces tight fragile coupling.
- **Abstraction:** Exposes clean interfaces and essential operations while hiding implementation details using abstract classes and interfaces.

Page 2

## 2. Polymorphism (Compile-Time vs Runtime)
**Polymorphism** lets a single interface operate uniformly over multiple underlying types:
- **Compile-Time (Static) Polymorphism:** Achieved via method overloading and operator overloading resolved by parameter signatures during compilation.
- **Runtime (Dynamic) Polymorphism:** Achieved via method overriding where base references invoke subclass implementations at runtime through a virtual method table (`vtable`).
