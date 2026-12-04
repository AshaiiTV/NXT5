import { Mesh, ShaderMaterial, Vector2 } from "three";
import { createCrystalGeometry } from "./five-crystal-geometry.js";

// The photograph supplies both the face and the colour seen through the cut
// edges. The softboxes stay in the viewer's frame as the crystal turns.
export function createCrystalSides(photograph, posterWidth, posterHeight) {
  const material = new ShaderMaterial({
    uniforms: {
      artwork: { value: photograph },
      posterSize: { value: new Vector2(posterWidth, posterHeight) },
    },
    vertexShader: `
      uniform vec2 posterSize;
      varying vec3 surfaceNormal;
      varying float bevelSlope;
      varying vec2 viewPositionXY;
      varying vec2 mineralUV;
      varying vec2 viewShift;
      varying vec3 crystal;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.);
        surfaceNormal = normalMatrix * normal;
        bevelSlope = abs(normal.z);
        viewPositionXY = viewPosition.xy / posterSize.y;
        crystal = vec3(position.xy / posterSize.y, uv.y);

        // Look into the neighbouring facet. The optical path increases
        // through the thickness and shifts with the angle of the observer.
        vec2 inward = -normal.xy / max(length(normal.xy), .001);
        viewShift = vec2(modelViewMatrix[0].z, modelViewMatrix[1].z);
        mineralUV = .5 + position.xy / posterSize
          + ((.013 + .052 * uv.y) * inward - .034 * uv.y * viewShift)
            * posterSize.y / posterSize;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D artwork;
      varying vec3 surfaceNormal;
      varying float bevelSlope;
      varying vec2 viewPositionXY;
      varying vec2 mineralUV;
      varying vec2 viewShift;
      varying vec3 crystal;

      // Angular extent of a rectangular studio light in the reflected view.
      float softbox(vec3 ray, vec3 aim, vec2 halfSize) {
        vec3 side = normalize(cross(vec3(0., 1., 0.), aim));
        vec3 up = cross(aim, side);
        vec2 edges = abs(vec2(dot(ray, side), dot(ray, up)));
        vec2 coverage = 1. - smoothstep(vec2(0.), halfSize, edges);
        return coverage.x * coverage.y * smoothstep(.25, .65, dot(ray, aim));
      }
      void main() {
        float depth = crystal.z;
        vec3 n = normalize(surfaceNormal);
        vec3 ray = reflect(vec3(0., 0., -1.), n);

        // Two fixed internal cleavage planes break the transmitted image
        // into broad facets. Filter their boundaries at the screen pixel size.
        vec2 cuts = depth - vec2(.39 + dot(crystal.xy, vec2(2.2, -1.65)),
                                 .64 + dot(crystal.xy, vec2(-1.7, 1.25)));
        vec2 feather = max(fwidth(cuts), vec2(.003));
        vec2 facet = smoothstep(-feather, feather, cuts);
        vec4 mineral = texture2D(artwork, mineralUV + depth * vec2(.014 * facet.x, -.012 * facet.y));
        // A second optical path samples the broad, uninterrupted upper slab
        // of the master. Its photographed diagonal cuts remain visible on
        // the long walls, and slide below the polished surface on a turn.
        vec2 slabUV = vec2(.545 + .51 * crystal.y + .10 * crystal.x,
                           .689 + .15 * crystal.x - .095 * crystal.y);
        slabUV += depth * (vec2(.09, .059) - .068 * viewShift)
          + vec2(.053 * facet.x, -.024 * facet.y);
        slabUV = clamp(slabUV, vec2(.39, .635), vec2(.75, .775));
        vec3 core = texture2D(artwork, slabUV).rgb;
        float exposure = max(dot(n, vec3(-.56, .76, .33)), 0.);
        vec3 glass = mix(vec3(.004, .0015, .023), vec3(.021, .006, .072), exposure);
        glass += core * vec3(.71, .49, .84) * (.48 + .59 * facet.x - .25 * facet.y);
        glass += mineral.rgb / (1. + 2. * mineral.rgb) * mineral.a * vec3(.45, .28, .51);
        // Light focuses where the two buried planes pass one another. Their
        // unequal widths and feathered ends read as cuts inside the stone.
        vec2 focus = exp2(-abs(cuts) * vec2(12., 17.));
        float caustic = focus.x * (.23 + .77 * facet.y)
          + focus.y * (.20 + .69 * (1. - facet.x));
        float causticEdge = 1. - smoothstep(feather.x, .033 + feather.x, abs(cuts.x));
        caustic += .85 * causticEdge * exp2(-4. * abs(cuts.y));
        glass += vec3(.14, .060, .39) * caustic * (.30 + .70 * max(n.z, 0.));
        glass *= exp2(-depth * vec3(1.12, 1.36, .86));

        float fresnel = .060 + .52 * pow(1. - clamp(n.z, 0., 1.), 3.);
        vec3 environment = mix(vec3(.015, .014, .040), vec3(.11, .075, .20),
                               smoothstep(-.65, .82, ray.y));
        vec3 viewOffset = vec3(viewPositionXY, 0.);
        vec3 towardKey = normalize(vec3(-.69, .19, -.26) - viewOffset);
        vec3 towardRim = normalize(vec3(.64, -.08, -.30) - viewOffset);
        float key = softbox(ray, towardKey, vec2(.52, .27));
        float rim = softbox(ray, towardRim, vec2(.50, .28));
        environment += key * vec3(2.4, 1.8, 2.6) + rim * vec3(2., .87, 2.3);
        // On a beveled edge a compact light produces a narrow travelling
        // glint. The uncut parts of the walls retain their deeper midtone.
        float glint = softbox(ray, towardKey, vec2(.62, .095))
          + .85 * softbox(ray, towardRim, vec2(.60, .105));
        float polish = smoothstep(.035, .30, bevelSlope);
        vec3 surface = mix(glass, environment, fresnel);
        surface += glint * polish * (.20 + .85 * fresnel) * vec3(.88, .75, 1.07);
        gl_FragColor = vec4(surface, 1.);
        #include <colorspace_fragment>
      }
    `,
  });
  return new Mesh(createCrystalGeometry(posterHeight), material);
}
