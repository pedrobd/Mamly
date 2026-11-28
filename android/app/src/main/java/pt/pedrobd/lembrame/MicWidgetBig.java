package pt.pedrobd.lembrame;

/** Widget grande (2×2): cartão com o botão do microfone. Abre o Mamly já a ouvir. */
public class MicWidgetBig extends MicWidget {
    @Override protected int layout() { return R.layout.widget_big; }
    @Override protected boolean showsNext() { return true; }
}
