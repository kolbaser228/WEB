def gauss_elimination(A, b, progress_callback=None):
    n = len(A)
    for k in range(n):
        max_row = max(range(k, n), key=lambda i: abs(A[i][k]))
        if abs(A[max_row][k]) < 1e-12:
            raise ValueError("Matrix is singular or nearly singular")
        if max_row != k:
            A[k], A[max_row] = A[max_row], A[k]
        pivot = A[k][k]
        A[k] = [a / pivot for a in A[k]]
        b[k] /= pivot



        for i in range(k + 1, n):
            factor = A[i][k]
            for j in range(k, n):
                A[i][j] -= factor * A[k][j]
            b[i] -= factor * b[k]
        if progress_callback:
            progress_callback(k / n * 100)

    x = [0] * n
    for i in range(n - 1, -1, -1):
        s = b[i] - sum(A[i][j] * x[j] for j in range(i + 1, n))
        x[i] = s / A[i][i]
        if progress_callback:
            progress_callback((n + (n - i)) / (2 * n) * 100)
    return x