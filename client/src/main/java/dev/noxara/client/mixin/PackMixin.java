package dev.noxara.client.mixin;

import java.nio.file.Path;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.resources.ClientPackSource;
import net.minecraft.server.packs.PackType;
import net.minecraft.server.packs.VanillaPackResourcesBuilder;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/**
 * Fabric Loader alone does not load a mod's pictures and fonts, so they go into Minecraft's own pack.
 * That way Noxara does not need Fabric API, and a resource pack can still replace them.
 */
@Mixin(ClientPackSource.class)
abstract class PackMixin {
    @Redirect(method = "createVanillaPackSource", at = @At(value = "INVOKE", target = "Lnet/minecraft/server/packs/VanillaPackResourcesBuilder;applyDevelopmentConfig()Lnet/minecraft/server/packs/VanillaPackResourcesBuilder;"))
    private static VanillaPackResourcesBuilder noxara$assets(VanillaPackResourcesBuilder pack) {
        pack.applyDevelopmentConfig();
        Path assets = FabricLoader.getInstance().getModContainer("noxara").flatMap(m -> m.findPath("assets")).orElse(null);
        return assets == null ? pack : pack.exposeNamespace("noxara").pushAssetPath(PackType.CLIENT_RESOURCES, assets);
    }
}
