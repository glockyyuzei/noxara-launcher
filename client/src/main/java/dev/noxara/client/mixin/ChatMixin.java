package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import java.util.List;
import net.minecraft.client.gui.components.ChatComponent;
import net.minecraft.client.multiplayer.chat.GuiMessage;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Chat: the time in front, and repeated lines in one. */
@Mixin(ChatComponent.class)
abstract class ChatMixin {
    @Shadow @Final private List<GuiMessage> allMessages;
    @Shadow private void refreshTrimmedMessages() { }
    @ModifyVariable(method = "addMessage", at = @At("HEAD"), argsOnly = true)
    private Component noxara$text(Component text) {
        if (!Noxara.CLIENT || !Mods.CHAT.on()) return text; var chat = Mods.CHAT; String plain = text.getString(); boolean again = chat.stack.get() && !plain.isBlank() && plain.equals(chat.last) && !allMessages.isEmpty(); chat.times = again ? chat.times + 1 : 1; chat.last = plain;
        if (again) { allMessages.removeFirst(); refreshTrimmedMessages(); }
        return chat.stamp(text, chat.times);
    }
}
