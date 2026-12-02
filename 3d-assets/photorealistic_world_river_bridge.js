function createModel(THREE) {
    const root = new THREE.Group();
    root.name = "photorealistic_world_river_sanctuary";

    // ==========================================
    // 1. PBR MASTER MATERIALS (Photorealistic Subtle Roughness)
    // ==========================================
    const grassMaterial = new THREE.MeshStandardMaterial({
        color: 0x3b6e22,
        roughness: 0.88,
        metalness: 0.04,
        flatShading: true
    });

    const soilCliffMaterial = new THREE.MeshStandardMaterial({
        color: 0x4a3728,
        roughness: 0.94,
        metalness: 0.06,
        flatShading: true
    });

    const riverbedMaterial = new THREE.MeshStandardMaterial({
        color: 0x222421,
        roughness: 0.92,
        metalness: 0.12
    });

    const riverWaterMaterial = new THREE.MeshPhysicalMaterial({
        color: 0x0f6f8a,
        transmission: 0.82,
        opacity: 0.92,
        transparent: true,
        roughness: 0.06,
        metalness: 0.08,
        ior: 1.333,
        reflectivity: 0.9
    });

    const weatheredStoneMaterial = new THREE.MeshStandardMaterial({
        color: 0x585754,
        roughness: 0.86,
        metalness: 0.14,
        flatShading: true
    });

    const mossStoneMaterial = new THREE.MeshStandardMaterial({
        color: 0x3d4733,
        roughness: 0.90,
        metalness: 0.08,
        flatShading: true
    });

    const timberDarkMaterial = new THREE.MeshStandardMaterial({
        color: 0x422a18,
        roughness: 0.78,
        metalness: 0.05
    });

    const timberPlankMaterial = new THREE.MeshStandardMaterial({
        color: 0x5a3d24,
        roughness: 0.72,
        metalness: 0.04
    });

    const oakFoliageMaterial = new THREE.MeshStandardMaterial({
        color: 0x2e5c1e,
        roughness: 0.84,
        metalness: 0.02,
        flatShading: true
    });

    const pineFoliageMaterial = new THREE.MeshStandardMaterial({
        color: 0x183c28,
        roughness: 0.80,
        metalness: 0.03,
        flatShading: true
    });

    const birchFoliageMaterial = new THREE.MeshStandardMaterial({
        color: 0x4d7c2a,
        roughness: 0.82,
        metalness: 0.02,
        flatShading: true
    });

    const birchBarkMaterial = new THREE.MeshStandardMaterial({
        color: 0xd6d1c4,
        roughness: 0.82,
        metalness: 0.08
    });

    const ironLanternMaterial = new THREE.MeshStandardMaterial({
        color: 0x1f2124,
        roughness: 0.35,
        metalness: 0.85
    });

    const lanternGlowMaterial = new THREE.MeshStandardMaterial({
        color: 0xffb03a,
        emissive: 0xff8c00,
        emissiveIntensity: 2.2,
        roughness: 0.15,
        metalness: 0.1
    });

    // ==========================================
    // 2. BASE & RIVERBED BASIN
    // ==========================================
    const basinGeometry = new THREE.BoxGeometry(14.0, 0.4, 10.0);
    const riverbedMesh = new THREE.Mesh(basinGeometry, riverbedMaterial);
    riverbedMesh.name = "riverbed_basin_foundation";
    riverbedMesh.position.set(0, 0.2, 0);
    riverbedMesh.receiveShadow = true;
    root.add(riverbedMesh);

    // ==========================================
    // 3. WEST LANDMASS (Left Island / Undulating Grassy Ridge)
    // ==========================================
    const westLandGroup = new THREE.Group();
    westLandGroup.name = "west_landmass_ridge";

    // West Cliff Base
    const westBaseGeom = new THREE.BoxGeometry(5.2, 0.9, 9.4);
    const westBaseMesh = new THREE.Mesh(westBaseGeom, soilCliffMaterial);
    westBaseMesh.name = "west_cliff_substructure";
    westBaseMesh.position.set(-4.3, 0.65, 0);
    westBaseMesh.receiveShadow = true;
    westBaseMesh.castShadow = true;
    westLandGroup.add(westBaseMesh);

    // West Topography Grassy Plane
    const westGridSegsX = 14;
    const westGridSegsZ = 18;
    const westTerrainGeom = new THREE.PlaneGeometry(5.2, 9.4, westGridSegsX, westGridSegsZ);
    westTerrainGeom.rotateX(-Math.PI / 2);
    const westPos = westTerrainGeom.attributes.position;

    for (let i = 0; i < westPos.count; i++) {
        const x = westPos.getX(i);
        const z = westPos.getZ(i);
        // Organic knolls and cliff drop towards river (x ~ 2.6 is river edge)
        const distToRiver = (2.6 - x) / 5.2; // 0 at river edge, 1 at far west
        const knoll = Math.sin(x * 1.8 + 0.5) * Math.cos(z * 1.2) * 0.42 + Math.sin(z * 2.5) * 0.18;
        const elevation = 1.1 + (distToRiver * 0.75) + knoll;
        westPos.setY(i, elevation);
    }
    westTerrainGeom.computeVertexNormals();

    const westGrassyMesh = new THREE.Mesh(westTerrainGeom, grassMaterial);
    westGrassyMesh.name = "west_grassy_meadow_surface";
    westGrassyMesh.position.set(-4.3, 0, 0);
    westGrassyMesh.receiveShadow = true;
    westGrassyMesh.castShadow = true;
    westLandGroup.add(westGrassyMesh);

    root.add(westLandGroup);

    // ==========================================
    // 4. EAST LANDMASS (Right Island / Forest Bluff)
    // ==========================================
    const eastLandGroup = new THREE.Group();
    eastLandGroup.name = "east_landmass_bluff";

    // East Cliff Base
    const eastBaseGeom = new THREE.BoxGeometry(5.2, 0.9, 9.4);
    const eastBaseMesh = new THREE.Mesh(eastBaseGeom, soilCliffMaterial);
    eastBaseMesh.name = "east_cliff_substructure";
    eastBaseMesh.position.set(4.3, 0.65, 0);
    eastBaseMesh.receiveShadow = true;
    eastBaseMesh.castShadow = true;
    eastLandGroup.add(eastBaseMesh);

    // East Topography Grassy Plane
    const eastGridSegsX = 14;
    const eastGridSegsZ = 18;
    const eastTerrainGeom = new THREE.PlaneGeometry(5.2, 9.4, eastGridSegsX, eastGridSegsZ);
    eastTerrainGeom.rotateX(-Math.PI / 2);
    const eastPos = eastTerrainGeom.attributes.position;

    for (let i = 0; i < eastPos.count; i++) {
        const x = eastPos.getX(i);
        const z = eastPos.getZ(i);
        // Elevation rises towards the east
        const distToRiver = (x + 2.6) / 5.2;
        const hill = Math.cos(x * 1.5 - 0.2) * Math.sin(z * 1.4) * 0.48 + Math.cos(z * 2.8) * 0.15;
        const elevation = 1.15 + (distToRiver * 0.85) + hill;
        eastPos.setY(i, elevation);
    }
    eastTerrainGeom.computeVertexNormals();

    const eastGrassyMesh = new THREE.Mesh(eastTerrainGeom, grassMaterial);
    eastGrassyMesh.name = "east_grassy_bluff_surface";
    eastGrassyMesh.position.set(4.3, 0, 0);
    eastGrassyMesh.receiveShadow = true;
    eastGrassyMesh.castShadow = true;
    eastLandGroup.add(eastGrassyMesh);

    root.add(eastLandGroup);

    // ==========================================
    // 5. PHOTOREALISTIC WATER SURFACE & RIVER DETAILS
    // ==========================================
    const waterGeom = new THREE.PlaneGeometry(3.6, 9.4, 16, 24);
    waterGeom.rotateX(-Math.PI / 2);
    const waterPos = waterGeom.attributes.position;
    for (let i = 0; i < waterPos.count; i++) {
        const x = waterPos.getX(i);
        const z = waterPos.getZ(i);
        const wave = Math.sin(z * 3.5 + x * 2.0) * 0.025 + Math.cos(x * 4.0 - z * 2.2) * 0.015;
        waterPos.setY(i, 0.72 + wave);
    }
    waterGeom.computeVertexNormals();

    const riverMesh = new THREE.Mesh(waterGeom, riverWaterMaterial);
    riverMesh.name = "river_sanctuary_water_surface";
    riverMesh.position.set(0, 0, 0);
    riverMesh.receiveShadow = true;
    root.add(riverMesh);

    // Riverbed Stepping Boulders & Rocks
    const boulderCoords = [
        [-1.6, 0.75, -2.8, 0.45],
        [-1.4, 0.72, 2.2, 0.38],
        [1.5, 0.74, -1.8, 0.42],
        [1.4, 0.73, 3.1, 0.35],
        [-0.3, 0.68, -3.5, 0.28],
        [0.4, 0.66, 3.8, 0.32],
        [-1.7, 0.85, 0.2, 0.48],
        [1.7, 0.82, -0.4, 0.52]
    ];

    const rocksGroup = new THREE.Group();
    rocksGroup.name = "riverbank_weathered_boulders";
    boulderCoords.forEach(([bx, by, bz, br], idx) => {
        const bGeom = new THREE.DodecahedronGeometry(br, 1);
        const bMat = (idx % 2 === 0) ? weatheredStoneMaterial : mossStoneMaterial;
        const boulder = new THREE.Mesh(bGeom, bMat);
        boulder.name = `river_boulder_${idx + 1}`;
        boulder.position.set(bx, by, bz);
        boulder.rotation.set(idx * 0.4, idx * 0.8, idx * 0.3);
        boulder.scale.set(1.1, 0.75, 0.95);
        boulder.castShadow = true;
        boulder.receiveShadow = true;
        rocksGroup.add(boulder);
    });
    root.add(rocksGroup);

    // ==========================================
    // 6. ARCHED STONE & TIMBER BRIDGE
    // ==========================================
    const bridgeGroup = new THREE.Group();
    bridgeGroup.name = "arched_stone_timber_bridge";
    bridgeGroup.position.set(0, 0, 0);

    // Left & Right Stone Abutments
    const leftAbutmentGeom = new THREE.BoxGeometry(0.8, 0.9, 1.6);
    const leftAbutment = new THREE.Mesh(leftAbutmentGeom, weatheredStoneMaterial);
    leftAbutment.name = "bridge_abutment_west";
    leftAbutment.position.set(-1.85, 0.85, 0);
    leftAbutment.castShadow = true;
    leftAbutment.receiveShadow = true;
    bridgeGroup.add(leftAbutment);

    const rightAbutmentGeom = new THREE.BoxGeometry(0.8, 0.9, 1.6);
    const rightAbutment = new THREE.Mesh(rightAbutmentGeom, weatheredStoneMaterial);
    rightAbutment.name = "bridge_abutment_east";
    rightAbutment.position.set(1.85, 0.85, 0);
    rightAbutment.castShadow = true;
    rightAbutment.receiveShadow = true;
    bridgeGroup.add(rightAbutment);

    // Arched Support Beams Underneath Deck
    const archBeamGeom = new THREE.BoxGeometry(3.6, 0.12, 0.18);
    const northBeam = new THREE.Mesh(archBeamGeom, timberDarkMaterial);
    northBeam.name = "bridge_structural_beam_north";
    northBeam.position.set(0, 1.15, 0.65);
    northBeam.castShadow = true;
    bridgeGroup.add(northBeam);

    const southBeam = new THREE.Mesh(archBeamGeom, timberDarkMaterial);
    southBeam.name = "bridge_structural_beam_south";
    southBeam.position.set(0, 1.15, -0.65);
    southBeam.castShadow = true;
    bridgeGroup.add(southBeam);

    // Individual Curved Wooden Planks
    const numPlanks = 18;
    const plankLength = 3.6;
    const plankWidth = 0.18;
    const plankDepth = 1.4;

    for (let i = 0; i < numPlanks; i++) {
        const t = (i / (numPlanks - 1)) * 2 - 1; // -1 to 1
        const px = t * (plankLength * 0.48);
        // Parabolic arch formula
        const py = 1.38 - (t * t * 0.28);
        const rotZ = -t * 0.15; // Planks tilt along arch

        const pGeom = new THREE.BoxGeometry(plankWidth, 0.07, plankDepth);
        const plank = new THREE.Mesh(pGeom, timberPlankMaterial);
        plank.name = `bridge_plank_${i + 1}`;
        plank.position.set(px, py, 0);
        plank.rotation.z = rotZ;
        plank.castShadow = true;
        plank.receiveShadow = true;
        bridgeGroup.add(plank);
    }

    // Bridge Handrail Posts & Rails
    const postPositions = [
        [-1.6, 0.62], [-0.8, 0.65], [0, 0.66], [0.8, 0.65], [1.6, 0.62],
        [-1.6, -0.62], [-0.8, -0.65], [0, -0.66], [0.8, -0.65], [1.6, -0.62]
    ];

    postPositions.forEach(([posPx, posPz], idx) => {
        const t = posPx / 1.7;
        const baseY = 1.38 - (t * t * 0.28);
        const postGeom = new THREE.CylinderGeometry(0.04, 0.05, 0.65, 8);
        const post = new THREE.Mesh(postGeom, timberDarkMaterial);
        post.name = `bridge_handrail_post_${idx + 1}`;
        post.position.set(posPx, baseY + 0.32, posPz);
        post.castShadow = true;
        bridgeGroup.add(post);

        // Lanterns on Entry Posts
        if (idx === 0 || idx === 4) {
            const lanternHousing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), ironLanternMaterial);
            lanternHousing.name = `bridge_lantern_housing_${idx + 1}`;
            lanternHousing.position.set(posPx, baseY + 0.74, posPz);
            bridgeGroup.add(lanternHousing);

            const lanternCore = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), lanternGlowMaterial);
            lanternCore.name = `bridge_lantern_glow_${idx + 1}`;
            lanternCore.position.set(posPx, baseY + 0.74, posPz);
            bridgeGroup.add(lanternCore);
        }
    });

    // Longitudinal Rails
    const railGeom = new THREE.BoxGeometry(3.6, 0.06, 0.08);
    const northRail = new THREE.Mesh(railGeom, timberDarkMaterial);
    northRail.name = "bridge_handrail_top_north";
    northRail.position.set(0, 1.76, 0.63);
    northRail.castShadow = true;
    bridgeGroup.add(northRail);

    const southRail = new THREE.Mesh(railGeom, timberDarkMaterial);
    southRail.name = "bridge_handrail_top_south";
    southRail.position.set(0, 1.76, -0.63);
    southRail.castShadow = true;
    bridgeGroup.add(southRail);

    root.add(bridgeGroup);

    // ==========================================
    // 7. REALISTIC PROCEDURAL TREES & FOLIAGE
    // ==========================================
    const treesGroup = new THREE.Group();
    treesGroup.name = "photorealistic_forest_trees";

    // Helper: Build an Ancient Broadleaf Oak
    function createAncientOak(x, z, scale, namePrefix) {
        const tree = new THREE.Group();
        tree.name = `${namePrefix}_ancient_oak`;
        tree.position.set(x, 1.45, z);
        tree.scale.set(scale, scale, scale);

        // Gnarled Trunk with base flare
        const trunkGeom = new THREE.CylinderGeometry(0.22, 0.38, 1.6, 10);
        const trunk = new THREE.Mesh(trunkGeom, timberDarkMaterial);
        trunk.name = `${namePrefix}_oak_trunk`;
        trunk.position.y = 0.8;
        trunk.rotation.z = 0.06;
        trunk.castShadow = true;
        trunk.receiveShadow = true;
        tree.add(trunk);

        // Lateral Branches
        const branchAngles = [0, Math.PI * 0.65, Math.PI * 1.3];
        branchAngles.forEach((ang, bIdx) => {
            const bGeom = new THREE.CylinderGeometry(0.08, 0.14, 0.9, 7);
            const branch = new THREE.Mesh(bGeom, timberDarkMaterial);
            branch.name = `${namePrefix}_oak_branch_${bIdx + 1}`;
            branch.position.set(Math.cos(ang) * 0.3, 1.4, Math.sin(ang) * 0.3);
            branch.rotation.set(Math.sin(ang) * 0.6, 0, Math.cos(ang) * 0.6);
            branch.castShadow = true;
            tree.add(branch);
        });

        // Volumetric Foliage Canopy (Multi-Cluster Organic Canopy)
        const canopyClusters = [
            [0, 2.2, 0, 0.95],
            [-0.6, 1.9, 0.4, 0.72],
            [0.6, 1.85, -0.4, 0.68],
            [0.3, 2.0, 0.6, 0.65],
            [-0.4, 2.35, -0.3, 0.75],
            [0, 2.6, 0, 0.62]
        ];

        canopyClusters.forEach(([cx, cy, cz, cr], cIdx) => {
            const leafGeom = new THREE.IcosahedronGeometry(cr, 1);
            const leafMesh = new THREE.Mesh(leafGeom, oakFoliageMaterial);
            leafMesh.name = `${namePrefix}_oak_canopy_cluster_${cIdx + 1}`;
            leafMesh.position.set(cx, cy, cz);
            leafMesh.rotation.set(cIdx * 0.7, cIdx * 1.1, cIdx * 0.4);
            leafMesh.castShadow = true;
            leafMesh.receiveShadow = true;
            tree.add(leafMesh);
        });

        return tree;
    }

    // Helper: Build an Alpine Scots Pine Tree
    function createAlpinePine(x, z, scale, namePrefix) {
        const tree = new THREE.Group();
        tree.name = `${namePrefix}_alpine_pine`;
        tree.position.set(x, 1.5, z);
        tree.scale.set(scale, scale, scale);

        // Slender Tall Trunk
        const trunkGeom = new THREE.CylinderGeometry(0.10, 0.18, 2.4, 8);
        const trunk = new THREE.Mesh(trunkGeom, timberDarkMaterial);
        trunk.name = `${namePrefix}_pine_trunk`;
        trunk.position.y = 1.2;
        trunk.castShadow = true;
        trunk.receiveShadow = true;
        tree.add(trunk);

        // Tiered Conifer Foliage Layers
        const tiers = [
            { y: 1.3, r: 0.85, h: 0.8 },
            { y: 1.8, r: 0.70, h: 0.75 },
            { y: 2.3, r: 0.52, h: 0.65 },
            { y: 2.75, r: 0.35, h: 0.55 },
            { y: 3.15, r: 0.18, h: 0.45 }
        ];

        tiers.forEach((t, tIdx) => {
            const coneGeom = new THREE.ConeGeometry(t.r, t.h, 7);
            const cone = new THREE.Mesh(coneGeom, pineFoliageMaterial);
            cone.name = `${namePrefix}_pine_tier_${tIdx + 1}`;
            cone.position.y = t.y;
            cone.rotation.y = tIdx * 0.5;
            cone.castShadow = true;
            cone.receiveShadow = true;
            tree.add(cone);
        });

        return tree;
    }

    // Helper: Build a River Birch Tree
    function createRiverBirch(x, z, scale, namePrefix) {
        const tree = new THREE.Group();
        tree.name = `${namePrefix}_river_birch`;
        tree.position.set(x, 1.25, z);
        tree.scale.set(scale, scale, scale);

        // Leaning White Bark Trunk
        const trunkGeom = new THREE.CylinderGeometry(0.09, 0.15, 1.8, 8);
        const trunk = new THREE.Mesh(trunkGeom, birchBarkMaterial);
        trunk.name = `${namePrefix}_birch_trunk`;
        trunk.position.set(0.15, 0.9, 0);
        trunk.rotation.z = -0.16; // Leans slightly towards the river
        trunk.castShadow = true;
        trunk.receiveShadow = true;
        tree.add(trunk);

        // Birch Soft Leaf Masses
        const clusters = [
            [0.35, 1.7, 0, 0.65],
            [0.6, 2.1, 0.2, 0.55],
            [0.1, 2.2, -0.3, 0.52],
            [0.4, 2.55, 0, 0.45]
        ];

        clusters.forEach(([cx, cy, cz, cr], cIdx) => {
            const leafMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 1), birchFoliageMaterial);
            leafMesh.name = `${namePrefix}_birch_foliage_${cIdx + 1}`;
            leafMesh.position.set(cx, cy, cz);
            leafMesh.castShadow = true;
            leafMesh.receiveShadow = true;
            tree.add(leafMesh);
        });

        return tree;
    }

    // Plant trees on Left Landmass
    treesGroup.add(createAncientOak(-4.6, -1.8, 1.15, "tree_west_1"));
    treesGroup.add(createRiverBirch(-2.6, 2.2, 1.05, "tree_west_2"));
    treesGroup.add(createAlpinePine(-5.2, 2.4, 0.95, "tree_west_3"));

    // Plant trees on Right Landmass
    treesGroup.add(createAlpinePine(4.8, -2.2, 1.25, "tree_east_1"));
    treesGroup.add(createAlpinePine(5.4, -0.5, 1.05, "tree_east_2"));
    treesGroup.add(createAncientOak(4.4, 2.0, 1.1, "tree_east_3"));
    treesGroup.add(createRiverBirch(2.8, -2.6, 0.9, "tree_east_4"));

    // Undergrowth Bushes
    const bushPositions = [
        [-3.2, 1.3, -0.8, 0.35],
        [-2.4, 1.15, 0.9, 0.3],
        [3.0, 1.2, 0.8, 0.38],
        [3.6, 1.35, -1.2, 0.32]
    ];
    bushPositions.forEach(([bx, by, bz, br], bIdx) => {
        const bushGeom = new THREE.DodecahedronGeometry(br, 1);
        const bush = new THREE.Mesh(bushGeom, oakFoliageMaterial);
        bush.name = `riverbank_wild_bush_${bIdx + 1}`;
        bush.position.set(bx, by, bz);
        bush.castShadow = true;
        bush.receiveShadow = true;
        treesGroup.add(bush);
    });

    root.add(treesGroup);

    return root;
}