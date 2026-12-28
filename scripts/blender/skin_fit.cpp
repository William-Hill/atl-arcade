// Offline weight fitting for the current Nia and Marcus authoring meshes.
// Samples are the four possible bone-transformed positions of each vertex
// in each pose. Optimise their convex combination. All positions in metres.
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

namespace {
using Point = std::array<float, 3>;
using Weight = std::array<float, 4>;
using Corner = std::array<Point, 4>;
using Edge = std::array<int, 2>;

float dot(Point a, Point b) {
    return a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
}

Point diff(Point a, Point b) {
    return {a[0] - b[0], a[1] - b[1], a[2] - b[2]};
}
}

// The Python caller validates the arrays, their shapes and all indices.
// The optimiser changes weights in place. The animation matrices stay fixed.
extern "C" int fit(int n, int edgeCount, int frames, int iterations,
                   Weight* weights, const int* fixed, const Corner* sample,
                   const Edge* edges, const float* lengths, const float* limits, float stepScale) {
    const std::vector<Weight> ref(weights, weights + n);
    std::vector<Point> pose(n);
    std::vector<Weight> gradient(n), moment(n), variance(n);
    for (int step = 1; step <= iterations; ++step) {
        std::fill(gradient.begin(), gradient.end(), Weight{});
        for (int fi = 0; fi < frames; ++fi) {
            const auto corners = sample + n*fi;
            for (int i = 0; i < n; ++i) {
                Point p{};
                for (int k = 0; k < 4; ++k)
                    for (int d = 0; d < 3; ++d)
                        p[d] += weights[i][k] * corners[i][k][d];
                pose[i] = p;
            }
            for (int e = 0; e < edgeCount; ++e) {
                const auto [a, b] = edges[e];
                const Point v = diff(pose[a], pose[b]);
                const float len = sqrtf(dot(v, v));
                const float ratio = len / lengths[e];
                // Penalise stretch and crush, with a weak pull towards rest
                // lengths inside the target range. For weights constrained to
                // sum to one, the position derivative is bone minus blend.
                const float overflow = std::max(0.f, ratio - limits[fi]) + std::min(0.f, ratio - .45f);
                const float loss = overflow + .001f * (ratio - 1);
                const float scale = loss / (lengths[e] * std::max(len, 1e-6f));
                for (int k = 0; k < 4; ++k) {
                    if (!fixed[a]) gradient[a][k] += scale * dot(v, diff(corners[a][k], pose[a]));
                    if (!fixed[b]) gradient[b][k] -= scale * dot(v, diff(corners[b][k], pose[b]));
                }
            }
        }
        // Adam with a decaying step and regularisation towards the original
        // assignment. Normalise after clipping to nonnegative weights.
        float rate = stepScale * (.0008f + .012f * (1.f - float(step)/iterations))
                     * sqrtf(1.f - powf(.99f, step)) / (1.f - powf(.86f, step));
        if (step > iterations * .85f) rate *= .25f;
        for (int i = 0; i < n; ++i) {
            if (fixed[i]) continue;
            float sum = 0;
            for (int k = 0; k < 4; ++k) {
                float g = gradient[i][k]/frames + .002f * (weights[i][k] - ref[i][k]);
                float m = moment[i][k] = .86f * moment[i][k] + .14f * g;
                float v = variance[i][k] = .99f * variance[i][k] + .01f * g*g;
                weights[i][k] = std::max(0.f, weights[i][k] - rate * m / (sqrtf(v) + 1e-6f));
                sum += weights[i][k];
            }
            if (!(sum > 0.f) || !std::isfinite(sum)) return 1;
            for (auto& w : weights[i]) w /= sum;
        }
    }
    return 0;
}
