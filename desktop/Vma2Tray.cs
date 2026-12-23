using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace VirtualGrandMA2Tray
{
    static class NativeMessages
    {
        public static readonly int HWND_BROADCAST = 0xFFFF;
        public static readonly int ShowExistingWindow = RegisterWindowMessage("VirtualGrandMA2ConsoleServer_ShowWindow");

        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
        public static extern int RegisterWindowMessage(string lpString);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool PostMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);
    }

    static class Program
    {
        private static Mutex _singleInstanceMutex;

        [STAThread]
        static void Main(string[] args)
        {
            bool createdNew;
            _singleInstanceMutex = new Mutex(true, "VirtualGrandMA2ConsoleServer_SingleInstance", out createdNew);
            if (!createdNew)
            {
                // Wake up the existing tray instance and bring its window to front.
                NativeMessages.PostMessage(
                    new IntPtr(NativeMessages.HWND_BROADCAST),
                    NativeMessages.ShowExistingWindow,
                    IntPtr.Zero,
                    IntPtr.Zero
                );
                return;
            }

            bool startInTray = false;
            if (args != null)
            {
                foreach (string arg in args)
                {
                    if (string.Equals(arg, "--tray", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(arg, "--minimized", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(arg, "-tray", StringComparison.OrdinalIgnoreCase))
                    {
                        startInTray = true;
                        break;
                    }
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new TrayControlForm(startInTray));
            GC.KeepAlive(_singleInstanceMutex);
        }
    }

    static class HubColors
    {
        public static readonly Color Bg = Color.FromArgb(15, 15, 15);              // #0f0f0f
        public static readonly Color TitleBar = Color.FromArgb(18, 18, 18);        // #121212
        public static readonly Color Surface = Color.FromArgb(30, 30, 30);         // #1e1e1e
        public static readonly Color SurfaceSoft = Color.FromArgb(24, 24, 24);     // #181818
        public static readonly Color InputBg = Color.FromArgb(17, 17, 17);         // #111111
        public static readonly Color Border = Color.FromArgb(51, 51, 51);          // #333333
        public static readonly Color Divider = Color.FromArgb(42, 42, 42);         // #2a2a2a
        public static readonly Color Text = Color.FromArgb(224, 224, 224);         // #e0e0e0
        public static readonly Color TextBright = Color.FromArgb(255, 255, 255);   // #ffffff
        public static readonly Color TextMuted = Color.FromArgb(160, 160, 160);    // #a0a0a0
        public static readonly Color TextDim = Color.FromArgb(115, 115, 115);      // #737373
        public static readonly Color FooterDim = Color.FromArgb(102, 102, 102);    // #666666

        public static readonly Color Accent = Color.FromArgb(253, 216, 53);        // #fdd835
        public static readonly Color AccentHover = Color.FromArgb(255, 235, 59);   // #ffeb3b
        public static readonly Color AccentSoftText = Color.FromArgb(255, 245, 157); // #fff59d
        public static readonly Color Success = Color.FromArgb(0, 230, 118);        // #00e676
        public static readonly Color Warning = Color.FromArgb(255, 167, 38);       // #ffa726
        public static readonly Color Danger = Color.FromArgb(255, 82, 82);         // #ff5252
        public static readonly Color Info = Color.FromArgb(41, 182, 246);          // #29b6f6
    }

    static class HubDraw
    {
        public static GraphicsPath RoundedRect(Rectangle bounds, int radius)
        {
            GraphicsPath path = new GraphicsPath();
            if (radius <= 0)
            {
                path.AddRectangle(bounds);
                return path;
            }
            int d = radius * 2;
            if (d > bounds.Width) d = bounds.Width;
            if (d > bounds.Height) d = bounds.Height;
            path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
            path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        public static Color WithAlpha(Color color, int alpha)
        {
            if (alpha < 0) alpha = 0;
            if (alpha > 255) alpha = 255;
            return Color.FromArgb(alpha, color.R, color.G, color.B);
        }
    }

    class RoundedCardPanel : Panel
    {
        public int CornerRadius { get; set; }
        public Color FillColor { get; set; }
        public Color BorderColor { get; set; }
        public int BorderThickness { get; set; }

        public RoundedCardPanel()
        {
            CornerRadius = 12;
            FillColor = HubColors.Surface;
            BorderColor = HubColors.Border;
            BorderThickness = 1;
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            using (GraphicsPath path = HubDraw.RoundedRect(rect, CornerRadius))
            {
                using (SolidBrush fill = new SolidBrush(FillColor))
                {
                    e.Graphics.FillPath(fill, path);
                }
                if (BorderThickness > 0)
                {
                    using (Pen pen = new Pen(BorderColor, BorderThickness))
                    {
                        e.Graphics.DrawPath(pen, path);
                    }
                }
            }
        }
    }

    enum HubButtonStyle
    {
        GhostOutline,
        PrimaryYellow,
        PullGreen,
        SendBlue,
        DangerRed
    }

    class HubButton : Control
    {
        private HubButtonStyle _style = HubButtonStyle.GhostOutline;
        private bool _hover;
        private bool _pressed;

        public HubButtonStyle ButtonStyle
        {
            get { return _style; }
            set { _style = value; Invalidate(); }
        }

        public int CornerRadius { get; set; }

        public HubButton()
        {
            CornerRadius = 8;
            Cursor = Cursors.Hand;
            Font = new Font("Segoe UI", 8.75F, FontStyle.Bold);
            TabStop = true;
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.Selectable |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            _hover = true;
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            _hover = false;
            _pressed = false;
            Invalidate();
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button == MouseButtons.Left)
            {
                _pressed = true;
                Invalidate();
            }
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            _pressed = false;
            Invalidate();
        }

        protected override void OnTextChanged(EventArgs e)
        {
            base.OnTextChanged(e);
            Invalidate();
        }

        protected override void OnEnabledChanged(EventArgs e)
        {
            base.OnEnabledChanged(e);
            Cursor = Enabled ? Cursors.Hand : Cursors.Default;
            Invalidate();
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Enter || e.KeyCode == Keys.Space)
            {
                OnClick(EventArgs.Empty);
                e.Handled = true;
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            Color bg;
            Color border;
            Color fg;

            switch (_style)
            {
                case HubButtonStyle.PrimaryYellow:
                    bg = HubDraw.WithAlpha(HubColors.Accent, _pressed ? 70 : (_hover ? 52 : 28));
                    border = HubDraw.WithAlpha(HubColors.Accent, _hover ? 165 : 95);
                    fg = _hover ? HubColors.AccentHover : HubColors.Accent;
                    break;
                case HubButtonStyle.PullGreen:
                    bg = HubDraw.WithAlpha(HubColors.Success, _pressed ? 70 : (_hover ? 50 : 26));
                    border = HubDraw.WithAlpha(HubColors.Success, _hover ? 160 : 90);
                    fg = HubColors.Success;
                    break;
                case HubButtonStyle.SendBlue:
                    bg = HubDraw.WithAlpha(HubColors.Info, _pressed ? 70 : (_hover ? 50 : 26));
                    border = HubDraw.WithAlpha(HubColors.Info, _hover ? 160 : 90);
                    fg = HubColors.Info;
                    break;
                case HubButtonStyle.DangerRed:
                    bg = HubDraw.WithAlpha(HubColors.Danger, _pressed ? 72 : (_hover ? 52 : 26));
                    border = HubDraw.WithAlpha(HubColors.Danger, _hover ? 165 : 95);
                    fg = HubColors.Danger;
                    break;
                default:
                    bg = HubDraw.WithAlpha(Color.White, _pressed ? 30 : (_hover ? 20 : 8));
                    border = _hover ? Color.FromArgb(105, 105, 105) : HubColors.Border;
                    fg = _hover ? HubColors.TextBright : HubColors.TextMuted;
                    break;
            }

            if (!Enabled)
            {
                bg = HubDraw.WithAlpha(Color.White, 6);
                border = Color.FromArgb(44, 44, 44);
                fg = Color.FromArgb(95, 95, 95);
            }

            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            using (GraphicsPath path = HubDraw.RoundedRect(rect, CornerRadius))
            {
                using (SolidBrush b = new SolidBrush(bg))
                {
                    g.FillPath(b, path);
                }
                using (Pen p = new Pen(border, 1f))
                {
                    g.DrawPath(p, path);
                }
            }

            using (SolidBrush tb = new SolidBrush(fg))
            {
                StringFormat sf = new StringFormat();
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                sf.Trimming = StringTrimming.EllipsisCharacter;
                RectangleF textRect = new RectangleF(4, _pressed ? 1 : 0, Width - 8, Height);
                g.DrawString(Text, Font, tb, textRect, sf);
            }
        }
    }

    class HubStatusPill : Control
    {
        private Color _accent = HubColors.TextMuted;
        private bool _showDot = true;

        public Color AccentColor
        {
            get { return _accent; }
            set { _accent = value; Invalidate(); }
        }

        public bool ShowDot
        {
            get { return _showDot; }
            set { _showDot = value; Invalidate(); }
        }

        public HubStatusPill()
        {
            Font = new Font("Segoe UI", 7F, FontStyle.Bold);
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnTextChanged(EventArgs e)
        {
            base.OnTextChanged(e);
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            int radius = Math.Max(4, (Height - 1) / 2);

            using (GraphicsPath path = HubDraw.RoundedRect(rect, radius))
            {
                using (SolidBrush bg = new SolidBrush(HubDraw.WithAlpha(_accent, 28)))
                {
                    g.FillPath(bg, path);
                }
                using (Pen border = new Pen(HubDraw.WithAlpha(_accent, 95), 1f))
                {
                    g.DrawPath(border, path);
                }
            }

            float leftPad = 8f;
            if (_showDot)
            {
                float dotSize = 6f;
                float dotY = (Height - dotSize) / 2f;
                using (SolidBrush glow = new SolidBrush(HubDraw.WithAlpha(_accent, 55)))
                {
                    g.FillEllipse(glow, leftPad - 2f, dotY - 2f, dotSize + 4f, dotSize + 4f);
                }
                using (SolidBrush dot = new SolidBrush(_accent))
                {
                    g.FillEllipse(dot, leftPad, dotY, dotSize, dotSize);
                }
                leftPad += dotSize + 5f;
            }

            using (SolidBrush tb = new SolidBrush(_accent))
            {
                StringFormat sf = new StringFormat();
                sf.Alignment = _showDot ? StringAlignment.Near : StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                sf.FormatFlags = StringFormatFlags.NoWrap;
                RectangleF textRect = _showDot
                    ? new RectangleF(leftPad, 0, Width - leftPad - 6f, Height)
                    : new RectangleF(4f, 0, Width - 8f, Height);
                g.DrawString(Text, Font, tb, textRect, sf);
            }
        }
    }

    class HubSectionHeader : Control
    {
        public HubSectionHeader()
        {
            Font = new Font("Segoe UI", 7.25F, FontStyle.Bold);
            ForeColor = Color.FromArgb(136, 136, 136);
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnTextChanged(EventArgs e)
        {
            base.OnTextChanged(e);
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            string title = (Text ?? "").ToUpperInvariant();
            SizeF textSize = g.MeasureString(title, Font);
            float yCenter = Height / 2f;

            using (SolidBrush tb = new SolidBrush(ForeColor))
            {
                g.DrawString(title, Font, tb, 0f, yCenter - (textSize.Height / 2f) + 0.5f);
            }

            float lineStart = textSize.Width + 10f;
            if (lineStart < Width - 2)
            {
                using (Pen linePen = new Pen(Color.FromArgb(44, 44, 44), 1f))
                {
                    g.DrawLine(linePen, lineStart, yCenter, Width, yCenter);
                }
            }
        }
    }

    class HubToggleSwitch : Control
    {
        private bool _checked = true;
        private bool _hover;

        public event EventHandler CheckedChanged;

        public bool Checked
        {
            get { return _checked; }
            set
            {
                if (_checked == value) return;
                _checked = value;
                Invalidate();
                if (CheckedChanged != null) CheckedChanged(this, EventArgs.Empty);
            }
        }

        public HubToggleSwitch()
        {
            Font = new Font("Segoe UI", 7.75F, FontStyle.Bold);
            Cursor = Cursors.Hand;
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnClick(EventArgs e)
        {
            base.OnClick(e);
            Checked = !Checked;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            _hover = true;
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            _hover = false;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            int switchW = 30;
            int switchH = 16;
            int switchX = Width - switchW - 1;
            int switchY = (Height - switchH) / 2;

            Color labelColor = _checked ? HubColors.AccentSoftText : (_hover ? HubColors.Text : HubColors.TextDim);
            using (SolidBrush lb = new SolidBrush(labelColor))
            {
                StringFormat sf = new StringFormat();
                sf.Alignment = StringAlignment.Far;
                sf.LineAlignment = StringAlignment.Center;
                g.DrawString(Text, Font, lb, new RectangleF(0, 0, switchX - 6, Height), sf);
            }

            Rectangle trackRect = new Rectangle(switchX, switchY, switchW, switchH);
            Color trackFill = _checked
                ? HubDraw.WithAlpha(HubColors.Accent, _hover ? 235 : 205)
                : Color.FromArgb(_hover ? 66 : 52, _hover ? 66 : 52, _hover ? 66 : 52);
            Color trackBorder = _checked
                ? HubColors.Accent
                : Color.FromArgb(85, 85, 85);

            using (GraphicsPath path = HubDraw.RoundedRect(trackRect, switchH / 2))
            {
                using (SolidBrush tb = new SolidBrush(trackFill))
                {
                    g.FillPath(tb, path);
                }
                using (Pen tp = new Pen(trackBorder, 1f))
                {
                    g.DrawPath(tp, path);
                }
            }

            int knobSize = 10;
            int knobY = switchY + 3;
            int knobX = _checked ? (switchX + switchW - knobSize - 3) : (switchX + 3);
            using (SolidBrush kb = new SolidBrush(_checked ? Color.FromArgb(18, 18, 18) : Color.FromArgb(190, 190, 190)))
            {
                g.FillEllipse(kb, knobX, knobY, knobSize, knobSize);
            }
        }
    }

    class HubTitleButton : Control
    {
        private bool _hover;
        private bool _isClose;

        public bool IsCloseButton
        {
            get { return _isClose; }
            set { _isClose = value; Invalidate(); }
        }

        public HubTitleButton()
        {
            Cursor = Cursors.Hand;
            DoubleBuffered = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.SupportsTransparentBackColor |
                ControlStyles.UserPaint,
                true
            );
            BackColor = Color.Transparent;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            _hover = true;
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            _hover = false;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            if (_hover)
            {
                Color hoverBg = _isClose ? Color.FromArgb(205, 50, 50) : Color.FromArgb(44, 44, 44);
                using (SolidBrush b = new SolidBrush(hoverBg))
                {
                    g.FillRectangle(b, 0, 0, Width, Height);
                }
            }

            Color fg = _hover ? Color.White : Color.FromArgb(165, 165, 165);
            int cx = Width / 2;
            int cy = Height / 2;
            using (Pen p = new Pen(fg, 1.35f))
            {
                p.StartCap = LineCap.Round;
                p.EndCap = LineCap.Round;
                if (_isClose)
                {
                    g.DrawLine(p, cx - 4.5f, cy - 4.5f, cx + 4.5f, cy + 4.5f);
                    g.DrawLine(p, cx + 4.5f, cy - 4.5f, cx - 4.5f, cy + 4.5f);
                }
                else
                {
                    g.DrawLine(p, cx - 5f, cy + 0.5f, cx + 5f, cy + 0.5f);
                }
            }
        }
    }

    class HubDarkColorTable : ProfessionalColorTable
    {
        public override Color MenuBorder { get { return HubColors.Border; } }
        public override Color MenuItemBorder { get { return Color.FromArgb(68, 68, 68); } }
        public override Color MenuItemSelected { get { return Color.FromArgb(45, 45, 45); } }
        public override Color MenuItemSelectedGradientBegin { get { return Color.FromArgb(45, 45, 45); } }
        public override Color MenuItemSelectedGradientEnd { get { return Color.FromArgb(45, 45, 45); } }
        public override Color ToolStripDropDownBackground { get { return HubColors.Surface; } }
        public override Color ImageMarginGradientBegin { get { return HubColors.Surface; } }
        public override Color ImageMarginGradientMiddle { get { return HubColors.Surface; } }
        public override Color ImageMarginGradientEnd { get { return HubColors.Surface; } }
        public override Color SeparatorDark { get { return HubColors.Divider; } }
        public override Color SeparatorLight { get { return HubColors.Divider; } }
    }

    class HubDarkMenuRenderer : ToolStripProfessionalRenderer
    {
        public HubDarkMenuRenderer() : base(new HubDarkColorTable())
        {
            RoundedEdges = false;
        }

        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)
        {
            using (SolidBrush bg = new SolidBrush(HubColors.Surface))
            {
                e.Graphics.FillRectangle(bg, e.AffectedBounds);
            }
        }

        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            Rectangle r = new Rectangle(0, 0, e.AffectedBounds.Width - 1, e.AffectedBounds.Height - 1);
            using (Pen p = new Pen(HubColors.Border, 1))
            {
                e.Graphics.DrawRectangle(p, r);
            }
        }

        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            if (e.Item.Enabled && e.Item.Selected)
            {
                Rectangle r = new Rectangle(4, 1, e.Item.Width - 8, e.Item.Height - 2);
                using (GraphicsPath path = HubDraw.RoundedRect(r, 5))
                {
                    using (SolidBrush b = new SolidBrush(Color.FromArgb(48, 48, 48)))
                    {
                        g.FillPath(b, path);
                    }
                    using (Pen p = new Pen(Color.FromArgb(72, 72, 72), 1))
                    {
                        g.DrawPath(p, path);
                    }
                }
            }
            if (e.Item.Tag is Color)
            {
                Color dotColor = (Color)e.Item.Tag;
                float dotSize = 7f;
                float dotX = 12f;
                float dotY = (e.Item.Height - dotSize) / 2f;
                using (SolidBrush glow = new SolidBrush(HubDraw.WithAlpha(dotColor, 55)))
                {
                    g.FillEllipse(glow, dotX - 2f, dotY - 2f, dotSize + 4f, dotSize + 4f);
                }
                using (SolidBrush db = new SolidBrush(dotColor))
                {
                    g.FillEllipse(db, dotX, dotY, dotSize, dotSize);
                }
            }
        }

        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            if (e.Item.Tag is Color)
            {
                Rectangle rect = e.TextRectangle;
                int textStartX = 28;
                rect.X = textStartX;
                rect.Y = 0;
                rect.Height = e.Item.Height;
                rect.Width = Math.Max(0, e.Item.Width - textStartX - 10);
                // Draw directly so Enabled=false does not force washed-out disabled gray text.
                TextRenderer.DrawText(
                    e.Graphics,
                    e.Text,
                    e.TextFont,
                    rect,
                    HubColors.AccentSoftText,
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix
                );
                return;
            }
            else if (!e.Item.Enabled)
            {
                e.TextColor = HubColors.TextDim;
            }
            else if (e.Item.Selected)
            {
                e.TextColor = HubColors.TextBright;
            }
            else
            {
                e.TextColor = HubColors.Text;
            }
            base.OnRenderItemText(e);
        }

        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            using (Pen p = new Pen(HubColors.Divider, 1))
            {
                int y = e.Item.Height / 2;
                e.Graphics.DrawLine(p, 10, y, e.Item.Width - 10, y);
            }
        }
    }

    public class TrayControlForm : Form
    {
        private const int ServerPort = 3000;
        private const int MaxLogLines = 350;
        private const int WM_NCLBUTTONDOWN = 0xA1;
        private const int HTCAPTION = 0x2;
        private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        private const int DWMWCP_ROUND = 2;

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int Msg, int wParam, int lParam);

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("uxtheme.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
        private static extern int SetWindowTheme(IntPtr hwnd, string pszSubAppName, string pszSubIdList);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern bool DestroyIcon(IntPtr handle);

        private string _runtimeDir;
        private string _nodeExe;
        private string _serverScript;
        private string _distDir;
        private bool _preparingRuntime;

        private Process _serverProcess;
        private readonly object _procLock = new object();
        private bool _isExiting;
        private bool _stoppingByUser;
        private bool _startInTray;
        private bool _allowInitialShow;
        private bool _startedOnce;
        private bool _shownTrayBalloon;
        private bool _lanMode = true;
        private bool _serverRunning;
        private bool _telnetConnected;
        private string _telnetState = "disconnected";
        private string _telnetHost = "127.0.0.1";
        private int _telnetPort = 30000;
        private string _telnetVersion = "";
        private string _telnetLastError = "";
        private bool _artnetActive;
        private int _artnetUniverses;
        private int _artnetPollCount;
        private int _artnetDmxCount;
        private int _clientCount;
        private string _lastLoggedTelnetState = "";
        private DateTime _lastShownUtc = DateTime.MinValue;
        private DateTime _lastNotifyUtc = DateTime.MinValue;
        private Icon _currentTrayIcon;
        private string _currentTrayTooltip = "";
        private string _primaryLanUrl = "http://127.0.0.1:3000";
        private string _selectedAdapterIp; // null = auto (prioritizes MA-Net / Art-Net 2.x.x.x)

        private sealed class AdapterOption
        {
            public string Ip;
            public string InterfaceName;
            public bool IsLightingNet;
            public int Score;
        }

        private NotifyIcon _trayIcon;
        private ContextMenuStrip _trayMenu;
        private ToolStripMenuItem _menuStatusHeader;
        private ToolStripMenuItem _menuShowHide;
        private ToolStripMenuItem _menuRestartServer;
        private ToolStripMenuItem _menuToggleServer;
        private ToolStripMenuItem _menuOpenBrowser;
        private ToolStripMenuItem _menuCopyUrl;

        private HubStatusPill _serverPill;
        private Label _serverDetailLabel;
        private HubToggleSwitch _lanSwitch;
        private HubStatusPill _telnetPill;
        private Label _telnetDetailLabel;
        private HubStatusPill _clientsPill;
        private Label _clientsDetailLabel;
        private HubStatusPill _artnetPill;
        private Label _artnetDetailLabel;
        private Label _urlValueLabel;
        private TextBox _logBox;
        private HubButton _toggleBtn;
        private HubButton _restartBtn;
        private HubButton _openBtn;
        private HubButton _copyBtn;
        private HubButton _clearBtn;
        private HubButton _hideBtn;
        private System.Windows.Forms.Timer _pollTimer;

        private readonly Queue<string> _logLines = new Queue<string>();

        private Icon _baseIcon;
        private Bitmap _brandBitmap;
        private Icon _iconGreen;
        private Icon _iconAmber;
        private Icon _iconRed;

        public TrayControlForm() : this(false) { }

        public TrayControlForm(bool startInTray)
        {
            _startInTray = startInTray;
            _allowInitialShow = !startInTray;

            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            _runtimeDir = Path.Combine(baseDir, "runtime");
            _nodeExe = Path.Combine(_runtimeDir, "node.exe");
            _serverScript = Path.Combine(_runtimeDir, "server.cjs");
            _distDir = Path.Combine(_runtimeDir, "dist");

            LoadBrandAssets();
            _iconGreen = CreateStatusIcon(HubColors.Success);
            _iconAmber = CreateStatusIcon(HubColors.Warning);
            _iconRed = CreateStatusIcon(HubColors.Danger);

            InitializeUi();
            InitializeTray();
            RefreshPrimaryUrl();

            _pollTimer = new System.Windows.Forms.Timer();
            _pollTimer.Interval = 2500;
            _pollTimer.Tick += delegate { PollTelnetStatusAsync(); };
            _pollTimer.Start();

            HandleCreated += OnFormHandleCreated;
            KeyPreview = true;
            KeyDown += delegate(object s, KeyEventArgs e)
            {
                if (e.KeyCode == Keys.Escape)
                {
                    e.SuppressKeyPress = true;
                    HideToTray();
                }
            };
            FormClosing += OnFormClosing;

            if (_startInTray)
            {
                // Ensure the window handle exists immediately so BeginInvoke/WndProc work
                // even before the window is ever shown.
                IntPtr unused = Handle;
                if (unused != IntPtr.Zero) TriggerAutoStartOnce();
            }
            else
            {
                Shown += delegate { TriggerAutoStartOnce(); };
            }
        }

        private void TriggerAutoStartOnce()
        {
            if (_startedOnce) return;
            _startedOnce = true;
            EnsureRuntimeAndStart();
        }

        protected override void SetVisibleCore(bool value)
        {
            if (!_allowInitialShow && value)
            {
                // Keep hidden on initial --tray launch without flashing the window.
                base.SetVisibleCore(false);
                if (!IsHandleCreated) CreateHandle();
                TriggerAutoStartOnce();
                return;
            }
            base.SetVisibleCore(value);
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == NativeMessages.ShowExistingWindow)
            {
                ShowFromTray();
                return;
            }
            base.WndProc(ref m);
        }

        private void OnFormHandleCreated(object sender, EventArgs e)
        {
            try
            {
                int pref = DWMWCP_ROUND;
                DwmSetWindowAttribute(Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
            }
            catch
            {
                // Older Windows 10 — keeps crisp 1px border
            }

        }

        private void ApplyDarkScrollbar(object sender, EventArgs e)
        {
            try
            {
                Control c = sender as Control;
                if (c != null) SetWindowTheme(c.Handle, "DarkMode_Explorer", null);
            }
            catch
            {
                // Optional dark scrollbar theme (Windows 10 1809+)
            }
        }

        private static string StableNodePath()
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "VirtualGrandMA2",
                "node",
                "node.exe"
            );
        }

        // Keep node.exe at a fixed path so the Windows Firewall permission
        // survives app updates (build IDs change, node path does not).
        private static void EnsureStableNode(string buildDir)
        {
            string extracted = Path.Combine(buildDir, "node.exe");
            if (!File.Exists(extracted)) return;
            string stable = StableNodePath();
            bool needCopy = true;
            if (File.Exists(stable))
            {
                FileInfo a = new FileInfo(extracted);
                FileInfo b = new FileInfo(stable);
                needCopy = a.Length != b.Length || a.LastWriteTimeUtc != b.LastWriteTimeUtc;
            }
            if (needCopy)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(stable));
                File.Copy(extracted, stable, true);
                File.SetLastWriteTimeUtc(stable, File.GetLastWriteTimeUtc(extracted));
            }
            try { File.Delete(extracted); } catch { }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ClassStyle |= 0x00020000; // CS_DROPSHADOW
                return cp;
            }
        }

        private void LoadBrandAssets()
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("Vma2App.ico"))
                {
                    if (s != null)
                    {
                        using (MemoryStream ms = new MemoryStream())
                        {
                            s.CopyTo(ms);
                            ms.Position = 0;
                            using (Icon raw = new Icon(ms, new Size(48, 48)))
                            {
                                _baseIcon = (Icon)raw.Clone();
                                _brandBitmap = raw.ToBitmap();
                            }
                        }
                    }
                }
            }
            catch
            {
                _baseIcon = null;
                _brandBitmap = null;
            }
        }

        private void AttachWindowDrag(Control control)
        {
            control.MouseDown += delegate(object s, MouseEventArgs e)
            {
                if (e.Button == MouseButtons.Left)
                {
                    ReleaseCapture();
                    SendMessage(Handle, WM_NCLBUTTONDOWN, HTCAPTION, 0);
                }
            };
        }

        private string ReadEmbeddedBuildId()
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("Vma2BuildId.txt"))
                {
                    if (s == null) return "default";
                    using (StreamReader sr = new StreamReader(s, Encoding.UTF8))
                    {
                        string id = sr.ReadToEnd().Trim();
                        return string.IsNullOrEmpty(id) ? "default" : id;
                    }
                }
            }
            catch
            {
                return "default";
            }
        }

        private void EnsureRuntimeAndStart()
        {
            if (File.Exists(_nodeExe) && File.Exists(_serverScript) && Directory.Exists(_distDir))
            {
                StartServer();
                return;
            }

            if (_preparingRuntime) return;
            _preparingRuntime = true;
            UpdateStatusUi();

            Assembly asm = Assembly.GetExecutingAssembly();
            Stream checkStream = asm.GetManifestResourceStream("Vma2Payload.zip");
            if (checkStream == null)
            {
                _preparingRuntime = false;
                AppendLog("[ERROR] Runtime payload not found inside MA2-Focus-Server.exe.");
                UpdateStatusUi();
                return;
            }
            checkStream.Dispose();

            string buildId = ReadEmbeddedBuildId();
            string cacheRoot = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "VirtualGrandMA2",
                "runtime"
            );
            string targetDir = Path.Combine(cacheRoot, buildId);
            string targetNode = StableNodePath();
            string targetServer = Path.Combine(targetDir, "server.cjs");
            string targetDist = Path.Combine(targetDir, "dist");

            _runtimeDir = targetDir;
            _nodeExe = targetNode;
            _serverScript = targetServer;
            _distDir = targetDist;

            if (File.Exists(targetNode) && File.Exists(targetServer) && Directory.Exists(targetDist))
            {
                _preparingRuntime = false;
                StartServer();
                return;
            }

            AppendLog("[SETUP] Extracting standalone runtime for first run...");
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    if (Directory.Exists(cacheRoot))
                    {
                        foreach (string oldDir in Directory.GetDirectories(cacheRoot))
                        {
                            if (!string.Equals(oldDir, targetDir, StringComparison.OrdinalIgnoreCase))
                            {
                                try { Directory.Delete(oldDir, true); } catch { }
                            }
                        }
                    }

                    if (Directory.Exists(targetDir)) Directory.Delete(targetDir, true);
                    Directory.CreateDirectory(targetDir);
                    string tempZip = Path.Combine(cacheRoot, "payload_" + buildId + ".zip");
                    using (Stream resStream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Vma2Payload.zip"))
                    using (FileStream fs = File.Create(tempZip))
                    {
                        resStream.CopyTo(fs);
                    }
                    try
                    {
                        ZipFile.ExtractToDirectory(tempZip, targetDir);
                    }
                    finally
                    {
                        try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
                    }
                    EnsureStableNode(targetDir);

                    SafeInvoke(delegate
                    {
                        _preparingRuntime = false;
                        AppendLog("[SETUP] Runtime ready.");
                        StartServer();
                    });
                }
                catch (Exception ex)
                {
                    SafeInvoke(delegate
                    {
                        _preparingRuntime = false;
                        AppendLog("[ERROR] Failed to extract runtime: " + ex.Message);
                        UpdateStatusUi();
                    });
                }
            });
        }

        private void InitializeUi()
        {
            Text = "MA2 Focus Server";
            Icon = _baseIcon != null ? _baseIcon : _iconAmber;
            FormBorderStyle = FormBorderStyle.None;
            BackColor = HubColors.Bg;
            ForeColor = HubColors.Text;
            Font = new Font("Segoe UI", 9F, FontStyle.Regular);
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = new Size(640, 560);
            MinimumSize = new Size(640, 560);
            MaximumSize = new Size(640, 560);
            StartPosition = FormStartPosition.CenterScreen;
            DoubleBuffered = true;

            Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen borderPen = new Pen(HubColors.Border, 1))
                {
                    e.Graphics.DrawRectangle(borderPen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
                }
            };

            // ── Custom Titlebar (matches MA2 Hub shell-app) ──────────────────
            Panel titleBar = new Panel();
            titleBar.Location = new Point(1, 1);
            titleBar.Size = new Size(638, 34);
            titleBar.BackColor = HubColors.TitleBar;
            titleBar.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen line = new Pen(HubColors.Divider, 1))
                {
                    e.Graphics.DrawLine(line, 0, titleBar.Height - 1, titleBar.Width, titleBar.Height - 1);
                }
            };
            AttachWindowDrag(titleBar);
            Controls.Add(titleBar);

            PictureBox miniIcon = new PictureBox();
            miniIcon.Location = new Point(12, 8);
            miniIcon.Size = new Size(18, 18);
            miniIcon.SizeMode = PictureBoxSizeMode.Zoom;
            miniIcon.BackColor = Color.Transparent;
            if (_brandBitmap != null) miniIcon.Image = _brandBitmap;
            AttachWindowDrag(miniIcon);
            titleBar.Controls.Add(miniIcon);

            Label winTitle = new Label();
            winTitle.Text = "MA2 Focus Server";
            winTitle.Font = new Font("Segoe UI", 8.5F, FontStyle.Regular);
            winTitle.ForeColor = HubColors.TextMuted;
            winTitle.Location = new Point(36, 9);
            winTitle.AutoSize = true;
            winTitle.BackColor = Color.Transparent;
            AttachWindowDrag(winTitle);
            titleBar.Controls.Add(winTitle);

            HubTitleButton btnMin = new HubTitleButton();
            btnMin.Location = new Point(558, 0);
            btnMin.Size = new Size(40, 33);
            btnMin.IsCloseButton = false;
            btnMin.Click += delegate { HideToTray(); };
            titleBar.Controls.Add(btnMin);

            HubTitleButton btnClose = new HubTitleButton();
            btnClose.Location = new Point(598, 0);
            btnClose.Size = new Size(40, 33);
            btnClose.IsCloseButton = true;
            btnClose.Click += delegate { HideToTray(); };
            titleBar.Controls.Add(btnClose);

            // ── Hero Brand Header (matches MA2 Hub home-app) ─────────────────
            Panel heroLogoPanel = new Panel();
            heroLogoPanel.Location = new Point(16, 48);
            heroLogoPanel.Size = new Size(50, 50);
            heroLogoPanel.BackColor = Color.Transparent;
            heroLogoPanel.Paint += delegate(object s, PaintEventArgs e)
            {
                Graphics g = e.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                using (GraphicsPath gp = new GraphicsPath())
                {
                    gp.AddEllipse(2, 2, 46, 46);
                    using (PathGradientBrush pgb = new PathGradientBrush(gp))
                    {
                        pgb.CenterColor = HubDraw.WithAlpha(HubColors.Accent, 48);
                        pgb.SurroundColors = new Color[] { Color.Transparent };
                        g.FillPath(pgb, gp);
                    }
                }
                if (_brandBitmap != null)
                {
                    g.DrawImage(_brandBitmap, new Rectangle(5, 5, 40, 40));
                }
                else
                {
                    using (GraphicsPath box = HubDraw.RoundedRect(new Rectangle(6, 6, 38, 38), 10))
                    using (SolidBrush bg = new SolidBrush(HubColors.Surface))
                    using (Pen pen = new Pen(HubColors.Accent, 1.5f))
                    {
                        g.FillPath(bg, box);
                        g.DrawPath(pen, box);
                    }
                    using (Font f = new Font("Segoe UI", 10F, FontStyle.Bold))
                    using (SolidBrush tb = new SolidBrush(HubColors.Accent))
                    {
                        StringFormat sf = new StringFormat();
                        sf.Alignment = StringAlignment.Center;
                        sf.LineAlignment = StringAlignment.Center;
                        g.DrawString("MA2", f, tb, new RectangleF(6, 6, 38, 38), sf);
                    }
                }
            };
            Controls.Add(heroLogoPanel);

            Label brandMa2 = new Label();
            brandMa2.Text = "MA2";
            brandMa2.Font = new Font("Segoe UI", 17.5F, FontStyle.Bold);
            brandMa2.ForeColor = HubColors.TextBright;
            brandMa2.Location = new Point(70, 49);
            brandMa2.AutoSize = true;
            Controls.Add(brandMa2);

            Label brandSub = new Label();
            brandSub.Text = "Focus Server";
            brandSub.Font = new Font("Segoe UI", 17.5F, FontStyle.Bold);
            brandSub.ForeColor = HubColors.Accent;
            brandSub.Location = new Point(brandMa2.Left + brandMa2.PreferredWidth - 6, 49);
            brandSub.AutoSize = true;
            Controls.Add(brandSub);

            Label tagline = new Label();
            tagline.Text = "FOH Remote Server · Auto-sync & Art-Net for grandMA2 onPC";
            tagline.Font = new Font("Segoe UI", 8.5F, FontStyle.Regular);
            tagline.ForeColor = HubColors.TextMuted;
            tagline.Location = new Point(73, 81);
            tagline.AutoSize = true;
            Controls.Add(tagline);

            HubStatusPill portBadge = new HubStatusPill();
            portBadge.Text = "PORT " + ServerPort;
            portBadge.ShowDot = false;
            portBadge.AccentColor = HubColors.TextMuted;
            portBadge.Location = new Point(536, 58);
            portBadge.Size = new Size(84, 24);
            Controls.Add(portBadge);

            // ── Section: STATUS ──────────────────────────────────────────────
            HubSectionHeader connHeader = new HubSectionHeader();
            connHeader.Text = "STATUS";
            connHeader.Location = new Point(20, 108);
            connHeader.Size = new Size(600, 18);
            Controls.Add(connHeader);

            // Card 1: Web Server (HTTP host side)
            RoundedCardPanel serverCard = new RoundedCardPanel();
            serverCard.Location = new Point(20, 130);
            serverCard.Size = new Size(292, 72);
            Controls.Add(serverCard);

            Label serverCardTitle = new Label();
            serverCardTitle.Text = "Web Server";
            serverCardTitle.Font = new Font("Segoe UI", 9.5F, FontStyle.Bold);
            serverCardTitle.ForeColor = HubColors.TextBright;
            serverCardTitle.Location = new Point(14, 12);
            serverCardTitle.AutoSize = true;
            serverCard.Controls.Add(serverCardTitle);

            _serverPill = new HubStatusPill();
            _serverPill.Text = "STOPPED";
            _serverPill.AccentColor = HubColors.Danger;
            _serverPill.Location = new Point(190, 11);
            _serverPill.Size = new Size(88, 22);
            serverCard.Controls.Add(_serverPill);

            _serverDetailLabel = new Label();
            _serverDetailLabel.Text = "LAN · 0.0.0.0:3000";
            _serverDetailLabel.Font = new Font("Consolas", 8F, FontStyle.Regular);
            _serverDetailLabel.ForeColor = HubColors.TextMuted;
            _serverDetailLabel.Location = new Point(14, 44);
            _serverDetailLabel.Size = new Size(158, 18);
            _serverDetailLabel.AutoEllipsis = true;
            serverCard.Controls.Add(_serverDetailLabel);

            _lanSwitch = new HubToggleSwitch();
            _lanSwitch.Text = "Network";
            _lanSwitch.Checked = true;
            _lanSwitch.Location = new Point(176, 39);
            _lanSwitch.Size = new Size(102, 26);
            _lanSwitch.CheckedChanged += delegate
            {
                _lanMode = _lanSwitch.Checked;
                RefreshPrimaryUrl();
                UpdateServerDetailText();
                AppendLog("[CONFIG] Bind mode set to " + (_lanMode ? "Network (0.0.0.0)" : "Local (127.0.0.1)") + ". Click Restart to apply.");
            };
            serverCard.Controls.Add(_lanSwitch);

            // Card 2: grandMA2 Telnet (console link)
            RoundedCardPanel telnetCard = new RoundedCardPanel();
            telnetCard.Location = new Point(328, 130);
            telnetCard.Size = new Size(292, 72);
            Controls.Add(telnetCard);

            Label telnetCardTitle = new Label();
            telnetCardTitle.Text = "grandMA2 Telnet";
            telnetCardTitle.Font = new Font("Segoe UI", 9.5F, FontStyle.Bold);
            telnetCardTitle.ForeColor = HubColors.TextBright;
            telnetCardTitle.Location = new Point(14, 12);
            telnetCardTitle.AutoSize = true;
            telnetCard.Controls.Add(telnetCardTitle);

            _telnetPill = new HubStatusPill();
            _telnetPill.Text = "OFFLINE";
            _telnetPill.AccentColor = HubColors.Danger;
            _telnetPill.Location = new Point(176, 11);
            _telnetPill.Size = new Size(102, 22);
            telnetCard.Controls.Add(_telnetPill);

            _telnetDetailLabel = new Label();
            _telnetDetailLabel.Text = "Server stopped";
            _telnetDetailLabel.Font = new Font("Consolas", 8F, FontStyle.Regular);
            _telnetDetailLabel.ForeColor = HubColors.TextMuted;
            _telnetDetailLabel.Location = new Point(14, 44);
            _telnetDetailLabel.Size = new Size(264, 18);
            _telnetDetailLabel.AutoEllipsis = true;
            telnetCard.Controls.Add(_telnetDetailLabel);

            // Card 3: Active Clients (phones / tablets / APK sessions)
            RoundedCardPanel clientsCard = new RoundedCardPanel();
            clientsCard.Location = new Point(20, 212);
            clientsCard.Size = new Size(292, 66);
            Controls.Add(clientsCard);

            Label clientsCardTitle = new Label();
            clientsCardTitle.Text = "Active Clients";
            clientsCardTitle.Font = new Font("Segoe UI", 9.5F, FontStyle.Bold);
            clientsCardTitle.ForeColor = HubColors.TextBright;
            clientsCardTitle.Location = new Point(14, 11);
            clientsCardTitle.AutoSize = true;
            clientsCard.Controls.Add(clientsCardTitle);

            _clientsPill = new HubStatusPill();
            _clientsPill.Text = "0 IDLE";
            _clientsPill.AccentColor = HubColors.TextMuted;
            _clientsPill.Location = new Point(190, 10);
            _clientsPill.Size = new Size(88, 22);
            clientsCard.Controls.Add(_clientsPill);

            _clientsDetailLabel = new Label();
            _clientsDetailLabel.Text = "No remote sessions connected";
            _clientsDetailLabel.Font = new Font("Consolas", 8F, FontStyle.Regular);
            _clientsDetailLabel.ForeColor = HubColors.TextMuted;
            _clientsDetailLabel.Location = new Point(14, 40);
            _clientsDetailLabel.Size = new Size(264, 18);
            _clientsDetailLabel.AutoEllipsis = true;
            clientsCard.Controls.Add(_clientsDetailLabel);

            // Card 4: Art-Net DMX Listener
            RoundedCardPanel artnetCard = new RoundedCardPanel();
            artnetCard.Location = new Point(328, 212);
            artnetCard.Size = new Size(292, 66);
            Controls.Add(artnetCard);

            Label artnetCardTitle = new Label();
            artnetCardTitle.Text = "Art-Net DMX";
            artnetCardTitle.Font = new Font("Segoe UI", 9.5F, FontStyle.Bold);
            artnetCardTitle.ForeColor = HubColors.TextBright;
            artnetCardTitle.Location = new Point(14, 11);
            artnetCardTitle.AutoSize = true;
            artnetCard.Controls.Add(artnetCardTitle);

            _artnetPill = new HubStatusPill();
            _artnetPill.Text = "OFFLINE";
            _artnetPill.AccentColor = HubColors.Danger;
            _artnetPill.Location = new Point(182, 10);
            _artnetPill.Size = new Size(96, 22);
            artnetCard.Controls.Add(_artnetPill);

            _artnetDetailLabel = new Label();
            _artnetDetailLabel.Text = "UDP 6454 · Server stopped";
            _artnetDetailLabel.Font = new Font("Consolas", 8F, FontStyle.Regular);
            _artnetDetailLabel.ForeColor = HubColors.TextMuted;
            _artnetDetailLabel.Location = new Point(14, 40);
            _artnetDetailLabel.Size = new Size(264, 18);
            _artnetDetailLabel.AutoEllipsis = true;
            artnetCard.Controls.Add(_artnetDetailLabel);

            // ── Section: ACCESS & CONTROLS ───────────────────────────────────
            HubSectionHeader accessHeader = new HubSectionHeader();
            accessHeader.Text = "ACCESS & CONTROLS";
            accessHeader.Location = new Point(20, 292);
            accessHeader.Size = new Size(600, 18);
            Controls.Add(accessHeader);

            RoundedCardPanel accessCard = new RoundedCardPanel();
            accessCard.Location = new Point(20, 314);
            accessCard.Size = new Size(600, 58);
            Controls.Add(accessCard);

            RoundedCardPanel urlWell = new RoundedCardPanel();
            urlWell.CornerRadius = 8;
            urlWell.FillColor = HubColors.InputBg;
            urlWell.BorderColor = Color.FromArgb(46, 46, 46);
            urlWell.Location = new Point(12, 11);
            urlWell.Size = new Size(370, 36);
            accessCard.Controls.Add(urlWell);

            Label urlTag = new Label();
            urlTag.Text = "NETWORK";
            urlTag.Font = new Font("Segoe UI", 7F, FontStyle.Bold);
            urlTag.ForeColor = HubColors.TextDim;
            urlTag.Location = new Point(10, 12);
            urlTag.AutoSize = true;
            urlTag.Cursor = Cursors.Hand;
            urlTag.Click += delegate { ShowAdapterPickerMenu(urlWell); };
            urlWell.Controls.Add(urlTag);

            _urlValueLabel = new Label();
            _urlValueLabel.Text = _primaryLanUrl;
            _urlValueLabel.Font = new Font("Consolas", 10.25F, FontStyle.Bold);
            _urlValueLabel.ForeColor = HubColors.AccentSoftText;
            _urlValueLabel.Location = new Point(68, 9);
            _urlValueLabel.Size = new Size(262, 20);
            _urlValueLabel.Cursor = Cursors.Hand;
            _urlValueLabel.AutoEllipsis = true;
            _urlValueLabel.Click += delegate { CopyPrimaryUrl(); };
            urlWell.Controls.Add(_urlValueLabel);

            Label adapterDropBtn = new Label();
            adapterDropBtn.Text = "▾";
            adapterDropBtn.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
            adapterDropBtn.ForeColor = HubColors.TextMuted;
            adapterDropBtn.TextAlign = ContentAlignment.MiddleCenter;
            adapterDropBtn.Location = new Point(334, 4);
            adapterDropBtn.Size = new Size(28, 28);
            adapterDropBtn.Cursor = Cursors.Hand;
            adapterDropBtn.Click += delegate { ShowAdapterPickerMenu(urlWell); };
            urlWell.Controls.Add(adapterDropBtn);

            _copyBtn = new HubButton();
            _copyBtn.Text = "Copy URL";
            _copyBtn.ButtonStyle = HubButtonStyle.SendBlue;
            _copyBtn.Location = new Point(392, 11);
            _copyBtn.Size = new Size(94, 36);
            _copyBtn.Click += delegate { CopyPrimaryUrl(); };
            accessCard.Controls.Add(_copyBtn);

            _openBtn = new HubButton();
            _openBtn.Text = "Open Console";
            _openBtn.ButtonStyle = HubButtonStyle.PullGreen;
            _openBtn.Location = new Point(494, 11);
            _openBtn.Size = new Size(94, 36);
            _openBtn.Click += delegate { OpenBrowser(); };
            accessCard.Controls.Add(_openBtn);

            // ── Section: LIVE LOG ────────────────────────────────────────────
            HubSectionHeader logHeader = new HubSectionHeader();
            logHeader.Text = "LIVE LOG";
            logHeader.Location = new Point(20, 386);
            logHeader.Size = new Size(528, 18);
            Controls.Add(logHeader);

            _clearBtn = new HubButton();
            _clearBtn.Text = "Clear";
            _clearBtn.Font = new Font("Segoe UI", 7.5F, FontStyle.Bold);
            _clearBtn.CornerRadius = 6;
            _clearBtn.ButtonStyle = HubButtonStyle.GhostOutline;
            _clearBtn.Location = new Point(558, 383);
            _clearBtn.Size = new Size(62, 23);
            _clearBtn.Click += delegate
            {
                _logLines.Clear();
                _logBox.Clear();
            };
            Controls.Add(_clearBtn);

            RoundedCardPanel logCard = new RoundedCardPanel();
            logCard.CornerRadius = 10;
            logCard.FillColor = HubColors.InputBg;
            logCard.BorderColor = HubColors.Border;
            logCard.Location = new Point(20, 410);
            logCard.Size = new Size(600, 96);
            Controls.Add(logCard);

            _logBox = new TextBox();
            _logBox.Multiline = true;
            _logBox.ReadOnly = true;
            _logBox.ScrollBars = ScrollBars.Vertical;
            _logBox.BackColor = HubColors.InputBg;
            _logBox.ForeColor = Color.FromArgb(212, 212, 216);
            _logBox.Font = new Font("Consolas", 8.25F, FontStyle.Regular);
            _logBox.BorderStyle = BorderStyle.None;
            _logBox.Location = new Point(10, 8);
            _logBox.Size = new Size(582, 80);
            _logBox.HandleCreated += ApplyDarkScrollbar;
            logCard.Controls.Add(_logBox);

            // ── Footer Action Bar ────────────────────────────────────────────
            _toggleBtn = new HubButton();
            _toggleBtn.Text = "Start Server";
            _toggleBtn.ButtonStyle = HubButtonStyle.PullGreen;
            _toggleBtn.Location = new Point(20, 516);
            _toggleBtn.Size = new Size(112, 32);
            _toggleBtn.Click += delegate
            {
                if (_serverRunning) StopServer();
                else EnsureRuntimeAndStart();
            };
            Controls.Add(_toggleBtn);

            _restartBtn = new HubButton();
            _restartBtn.Text = "Restart";
            _restartBtn.ButtonStyle = HubButtonStyle.PrimaryYellow;
            _restartBtn.Location = new Point(140, 516);
            _restartBtn.Size = new Size(88, 32);
            _restartBtn.Click += delegate { RestartServer(); };
            Controls.Add(_restartBtn);

            _hideBtn = new HubButton();
            _hideBtn.Text = "Hide to Tray";
            _hideBtn.ButtonStyle = HubButtonStyle.GhostOutline;
            _hideBtn.Location = new Point(236, 516);
            _hideBtn.Size = new Size(106, 32);
            _hideBtn.Click += delegate { HideToTray(); };
            Controls.Add(_hideBtn);

            Label footerCopy = new Label();
            footerCopy.Text = "© 2026 zokuse";
            footerCopy.Font = new Font("Segoe UI", 8.25F, FontStyle.Regular);
            footerCopy.ForeColor = HubColors.FooterDim;
            footerCopy.Location = new Point(460, 524);
            footerCopy.Size = new Size(160, 18);
            footerCopy.TextAlign = ContentAlignment.MiddleRight;
            Controls.Add(footerCopy);
        }

        private void UpdateServerDetailText()
        {
            if (_serverDetailLabel != null)
            {
                _serverDetailLabel.Text = string.Format("{0} · {1}:{2}", _lanMode ? "LAN" : "Local", _lanMode ? "0.0.0.0" : "127.0.0.1", ServerPort);
            }
        }

        private void InitializeTray()
        {
            _trayMenu = new ContextMenuStrip();
            _trayMenu.Renderer = new HubDarkMenuRenderer();
            _trayMenu.ShowImageMargin = false;
            _trayMenu.Padding = new Padding(2, 4, 2, 4);
            _trayMenu.BackColor = HubColors.Surface;
            _trayMenu.ForeColor = HubColors.Text;
            _trayMenu.Font = new Font("Segoe UI", 8.75F, FontStyle.Regular);

            _menuStatusHeader = new ToolStripMenuItem("MA2 Focus Server · Stopped");
            _menuStatusHeader.Enabled = false;
            _menuStatusHeader.Padding = new Padding(28, 5, 16, 5);
            _menuStatusHeader.Font = new Font(_trayMenu.Font, FontStyle.Bold);
            _menuStatusHeader.Tag = HubColors.Danger;
            _trayMenu.Items.Add(_menuStatusHeader);

            _trayMenu.Items.Add(new ToolStripSeparator());

            _menuShowHide = new ToolStripMenuItem("Show Control Window");
            _menuShowHide.Font = new Font(_trayMenu.Font, FontStyle.Bold);
            _menuShowHide.Click += delegate
            {
                if (IsWindowVisibleAndActive()) HideToTray();
                else ShowFromTray();
            };
            _trayMenu.Items.Add(_menuShowHide);

            _menuOpenBrowser = new ToolStripMenuItem("Open Console in Browser");
            _menuOpenBrowser.Click += delegate { OpenBrowser(); };
            _trayMenu.Items.Add(_menuOpenBrowser);

            _menuCopyUrl = new ToolStripMenuItem("Copy Network URL");
            _menuCopyUrl.Click += delegate { CopyPrimaryUrl(); };
            _trayMenu.Items.Add(_menuCopyUrl);

            _trayMenu.Items.Add(new ToolStripSeparator());

            _menuRestartServer = new ToolStripMenuItem("Restart Server");
            _menuRestartServer.Click += delegate { RestartServer(); };
            _trayMenu.Items.Add(_menuRestartServer);

            _menuToggleServer = new ToolStripMenuItem("Stop Server");
            _menuToggleServer.Click += delegate
            {
                if (_serverRunning) StopServer();
                else EnsureRuntimeAndStart();
            };
            _trayMenu.Items.Add(_menuToggleServer);

            _trayMenu.Items.Add(new ToolStripSeparator());

            ToolStripMenuItem exitItem = new ToolStripMenuItem("Exit");
            exitItem.Click += delegate { ExitApp(); };
            _trayMenu.Items.Add(exitItem);

            _trayMenu.Opening += delegate { SyncTrayMenuState(); };

            _trayIcon = new NotifyIcon();
            _trayIcon.Icon = _iconAmber;
            _currentTrayIcon = _iconAmber;
            _trayIcon.Text = "MA2 Focus Server";
            _currentTrayTooltip = _trayIcon.Text;
            _trayIcon.ContextMenuStrip = _trayMenu;
            _trayIcon.Visible = true;
            _trayIcon.MouseClick += OnTrayMouseClick;
            _trayIcon.BalloonTipClicked += delegate { ShowFromTray(); };
        }

        private bool IsWindowVisibleAndActive()
        {
            return Visible && WindowState != FormWindowState.Minimized;
        }

        private void OnTrayMouseClick(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;

            if (IsWindowVisibleAndActive())
            {
                if ((DateTime.UtcNow - _lastShownUtc).TotalMilliseconds < 300) return;
                HideToTray();
            }
            else
            {
                ShowFromTray();
            }
        }

        private void SyncTrayMenuState()
        {
            RefreshPrimaryUrl();

            if (_menuStatusHeader != null)
            {
                if (_preparingRuntime)
                {
                    _menuStatusHeader.Text = "Preparing runtime...";
                    _menuStatusHeader.Tag = HubColors.Warning;
                }
                else if (!_serverRunning)
                {
                    _menuStatusHeader.Text = "Server Stopped";
                    _menuStatusHeader.Tag = HubColors.Danger;
                }
                else if (_telnetConnected)
                {
                    string hostText = string.IsNullOrEmpty(_telnetHost) ? "127.0.0.1" : _telnetHost;
                    _menuStatusHeader.Text = string.Format("MA2 OK · {0} · {1} {2}", hostText, _clientCount, _clientCount == 1 ? "client" : "clients");
                    _menuStatusHeader.Tag = HubColors.Success;
                }
                else if (_telnetState == "reconnecting" || _telnetState == "connecting")
                {
                    _menuStatusHeader.Text = string.Format("Server ON · MA2 connecting ({0} {1})", _clientCount, _clientCount == 1 ? "client" : "clients");
                    _menuStatusHeader.Tag = HubColors.Warning;
                }
                else
                {
                    _menuStatusHeader.Text = string.Format("Server ON · MA2 retrying ({0} {1})", _clientCount, _clientCount == 1 ? "client" : "clients");
                    _menuStatusHeader.Tag = HubColors.Warning;
                }
            }

            if (_menuShowHide != null)
            {
                _menuShowHide.Text = IsWindowVisibleAndActive() ? "Hide to Tray" : "Show Control Window";
            }
            if (_menuOpenBrowser != null)
            {
                _menuOpenBrowser.Enabled = _serverRunning && !_preparingRuntime;
            }
            if (_menuCopyUrl != null)
            {
                string shortUrl = _primaryLanUrl.Replace("http://", "");
                _menuCopyUrl.Text = (_lanMode ? "Copy Network URL (" : "Copy Local URL (") + shortUrl + ")";
                _menuCopyUrl.Enabled = _serverRunning && !_preparingRuntime;
            }
            if (_menuRestartServer != null)
            {
                _menuRestartServer.Enabled = !_preparingRuntime;
            }
            if (_menuToggleServer != null)
            {
                _menuToggleServer.Enabled = !_preparingRuntime;
                _menuToggleServer.Text = _preparingRuntime
                    ? "Preparing..."
                    : (_serverRunning ? "Stop Server" : "Start Server");
            }
        }

        private Icon CreateStatusIcon(Color dotColor)
        {
            Bitmap bmp = new Bitmap(32, 32);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.Clear(Color.Transparent);

                if (_brandBitmap != null)
                {
                    g.DrawImage(_brandBitmap, new Rectangle(0, 0, 30, 30));
                }
                else
                {
                    using (GraphicsPath path = HubDraw.RoundedRect(new Rectangle(2, 2, 28, 28), 6))
                    {
                        using (SolidBrush bg = new SolidBrush(HubColors.Bg))
                        {
                            g.FillPath(bg, path);
                        }
                        using (Pen border = new Pen(HubColors.Accent, 2f))
                        {
                            g.DrawPath(border, path);
                        }
                    }
                    using (Font f = new Font("Segoe UI", 8.25F, FontStyle.Bold, GraphicsUnit.Point))
                    using (SolidBrush tb = new SolidBrush(HubColors.Accent))
                    {
                        StringFormat sf = new StringFormat();
                        sf.Alignment = StringAlignment.Center;
                        sf.LineAlignment = StringAlignment.Center;
                        g.DrawString("MA2", f, tb, new RectangleF(1, 2, 30, 26), sf);
                    }
                }

                using (SolidBrush db = new SolidBrush(dotColor))
                {
                    g.FillEllipse(db, 19, 19, 11, 11);
                }
                using (Pen dp = new Pen(HubColors.Bg, 2f))
                {
                    g.DrawEllipse(dp, 19, 19, 11, 11);
                }
            }
            IntPtr hIcon = bmp.GetHicon();
            Icon cloned = (Icon)Icon.FromHandle(hIcon).Clone();
            DestroyIcon(hIcon);
            bmp.Dispose();
            return cloned;
        }

        private List<AdapterOption> GetActiveIpv4Adapters()
        {
            List<AdapterOption> list = new List<AdapterOption>();
            try
            {
                foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up) continue;
                    if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    IPInterfaceProperties props = ni.GetIPProperties();
                    bool hasGateway = false;
                    foreach (GatewayIPAddressInformation gw in props.GatewayAddresses)
                    {
                        if (gw.Address.AddressFamily == AddressFamily.InterNetwork && !gw.Address.Equals(IPAddress.Any))
                        {
                            hasGateway = true;
                            break;
                        }
                    }
                    foreach (UnicastIPAddressInformation ip in props.UnicastAddresses)
                    {
                        if (ip.Address.AddressFamily != AddressFamily.InterNetwork || IPAddress.IsLoopback(ip.Address)) continue;
                        byte[] b = ip.Address.GetAddressBytes();
                        if (b[0] == 169 && b[1] == 254) continue; // APIPA link-local, unreachable

                        // Prioritize lighting networks (grandMA2 / MA-Net / Art-Net 2.x.x.x)
                        // above home/internet Wi-Fi routers with a default gateway.
                        bool isMaNet = b[0] == 2;
                        int score = 10;
                        if (isMaNet) score = 100;
                        else if (b[0] == 10) score = 30;
                        else if (b[0] == 192 && b[1] == 168) score = 20;
                        else if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) score = 20;
                        if (hasGateway) score += 5;

                        list.Add(new AdapterOption
                        {
                            Ip = ip.Address.ToString(),
                            InterfaceName = ni.Name,
                            IsLightingNet = isMaNet,
                            Score = score
                        });
                    }
                }
            }
            catch
            {
                // ignore interface enumeration errors
            }
            list.Sort(delegate(AdapterOption a, AdapterOption b)
            {
                return b.Score.CompareTo(a.Score);
            });
            return list;
        }

        private string DetectPrimaryLanUrl()
        {
            if (!_lanMode)
            {
                return string.Format("http://127.0.0.1:{0}", ServerPort);
            }

            List<AdapterOption> adapters = GetActiveIpv4Adapters();
            if (!string.IsNullOrEmpty(_selectedAdapterIp))
            {
                foreach (AdapterOption opt in adapters)
                {
                    if (opt.Ip == _selectedAdapterIp)
                    {
                        return string.Format("http://{0}:{1}", opt.Ip, ServerPort);
                    }
                }
            }
            if (adapters.Count > 0)
            {
                return string.Format("http://{0}:{1}", adapters[0].Ip, ServerPort);
            }
            return string.Format("http://127.0.0.1:{0}", ServerPort);
        }

        private void ShowAdapterPickerMenu(Control anchor)
        {
            if (!_lanMode)
            {
                AppendLog("[INFO] Switch Network mode ON to select an adapter.");
                return;
            }
            List<AdapterOption> adapters = GetActiveIpv4Adapters();
            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Renderer = new HubDarkMenuRenderer();
            menu.ShowImageMargin = false;
            menu.Padding = new Padding(2, 4, 2, 4);
            menu.BackColor = HubColors.Surface;
            menu.ForeColor = HubColors.Text;
            menu.Font = new Font("Segoe UI", 8.5F, FontStyle.Regular);

            ToolStripMenuItem header = new ToolStripMenuItem("Select Display Adapter (Server listens on all 0.0.0.0)");
            header.Enabled = false;
            menu.Items.Add(header);
            menu.Items.Add(new ToolStripSeparator());

            if (adapters.Count == 0)
            {
                ToolStripMenuItem none = new ToolStripMenuItem("No active network adapters found");
                none.Enabled = false;
                menu.Items.Add(none);
            }
            else
            {
                string currentUrl = _primaryLanUrl;
                foreach (AdapterOption opt in adapters)
                {
                    string ip = opt.Ip;
                    string url = string.Format("http://{0}:{1}", ip, ServerPort);
                    string tag = opt.IsLightingNet ? " [MA-Net / Art-Net]" : "";
                    string prefix = (url == currentUrl) ? "● " : "   ";
                    ToolStripMenuItem item = new ToolStripMenuItem(
                        prefix + ip + ":" + ServerPort + "  (" + opt.InterfaceName + ")" + tag
                    );
                    item.Click += delegate
                    {
                        _selectedAdapterIp = ip;
                        RefreshPrimaryUrl();
                        AppendLog("[NETWORK] Primary URL set to " + _primaryLanUrl + " (" + opt.InterfaceName + "). All adapters stay active on 0.0.0.0:" + ServerPort + ".");
                    };
                    menu.Items.Add(item);
                }
            }

            menu.Closed += delegate
            {
                BeginInvoke((MethodInvoker)delegate { menu.Dispose(); });
            };
            menu.Show(anchor, new Point(0, anchor.Height + 2));
        }

        private void RefreshPrimaryUrl()
        {
            _primaryLanUrl = DetectPrimaryLanUrl();
            if (_urlValueLabel != null)
            {
                _urlValueLabel.Text = _primaryLanUrl;
            }
        }

        private void StartServer()
        {
            lock (_procLock)
            {
                if (_serverProcess != null && !_serverProcess.HasExited) return;

                if (!File.Exists(_nodeExe) || !File.Exists(_serverScript))
                {
                    AppendLog("[ERROR] Runtime is not ready yet. Retrying setup...");
                    UpdateStatusUi();
                    return;
                }

                try
                {
                    string bindHost = _lanMode ? "0.0.0.0" : "127.0.0.1";
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = _nodeExe;
                    psi.Arguments = "\"" + _serverScript + "\"";
                    psi.WorkingDirectory = _runtimeDir;
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    psi.RedirectStandardOutput = true;
                    psi.RedirectStandardError = true;
                    psi.RedirectStandardInput = true;
                    psi.StandardOutputEncoding = Encoding.UTF8;
                    psi.StandardErrorEncoding = Encoding.UTF8;
                    psi.EnvironmentVariables["HOST"] = bindHost;
                    psi.EnvironmentVariables["PORT"] = ServerPort.ToString();
                    psi.EnvironmentVariables["VMA2_DIST_DIR"] = _distDir;
                    psi.EnvironmentVariables["VMA2_WATCH_STDIN"] = "1";
                    psi.EnvironmentVariables["VMA2_AUTO_CONNECT"] = "1";

                    Process proc = new Process();
                    proc.StartInfo = psi;
                    proc.EnableRaisingEvents = true;
                    proc.OutputDataReceived += delegate(object s, DataReceivedEventArgs e)
                    {
                        if (!string.IsNullOrEmpty(e.Data)) AppendLog(e.Data);
                    };
                    proc.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e)
                    {
                        if (!string.IsNullOrEmpty(e.Data)) AppendLog("[ERR] " + e.Data);
                    };
                    proc.Exited += delegate
                    {
                        bool wasCurrentProcess = false;
                        lock (_procLock)
                        {
                            if (_serverProcess == proc)
                            {
                                _serverProcess = null;
                                wasCurrentProcess = true;
                            }
                        }
                        if (!wasCurrentProcess) return;

                        bool unexpected = !_isExiting && !_stoppingByUser;
                        _serverRunning = false;
                        _telnetConnected = false;
                        _telnetState = "stopped";
                        SafeInvoke(delegate
                        {
                            AppendLog(unexpected ? "[SERVER] Server process stopped unexpectedly." : "[SERVER] Server process stopped.");
                            UpdateStatusUi();
                            if (unexpected && !Visible)
                            {
                                ShowTrayNotification(
                                    "MA2 Focus Server Stopped",
                                    "Server process stopped unexpectedly. Click to view log.",
                                    ToolTipIcon.Warning
                                );
                            }
                        });
                    };

                    _stoppingByUser = false;
                    proc.Start();
                    proc.BeginOutputReadLine();
                    proc.BeginErrorReadLine();
                    _serverProcess = proc;
                    _serverRunning = true;
                    RefreshPrimaryUrl();
                    AppendLog(string.Format("[SERVER] Starting on {0}:{1}...", bindHost, ServerPort));
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        Thread.Sleep(1200);
                        PollTelnetStatusAsync();
                    });
                }
                catch (Exception ex)
                {
                    _serverRunning = false;
                    AppendLog("[ERROR] Failed to start server: " + ex.Message);
                }
            }
            UpdateStatusUi();
        }

        private void StopServer()
        {
            _stoppingByUser = true;
            Process proc = null;
            lock (_procLock)
            {
                proc = _serverProcess;
                _serverProcess = null;
            }
            if (proc != null)
            {
                try
                {
                    if (!proc.HasExited)
                    {
                        try
                        {
                            proc.StandardInput.Close();
                        }
                        catch
                        {
                            // ignore
                        }
                        if (!proc.WaitForExit(1800))
                        {
                            proc.Kill();
                        }
                    }
                }
                catch
                {
                    // ignore exit race
                }
                finally
                {
                    proc.Dispose();
                }
            }
            _serverRunning = false;
            _telnetConnected = false;
            _telnetState = "stopped";
            _telnetVersion = "";
            _telnetLastError = "";
            _artnetActive = false;
            _artnetUniverses = 0;
            _artnetPollCount = 0;
            _artnetDmxCount = 0;
            _clientCount = 0;
            _lastLoggedTelnetState = "";
            UpdateStatusUi();
        }

        private void RestartServer()
        {
            AppendLog("[SERVER] Restarting server...");
            StopServer();
            EnsureRuntimeAndStart();
        }

        private void PollTelnetStatusAsync()
        {
            if (!_serverRunning || _isExiting) return;
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(
                        string.Format("http://127.0.0.1:{0}/api/telnet", ServerPort)
                    );
                    req.Method = "GET";
                    req.Timeout = 1500;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        string json = sr.ReadToEnd();
                        string state = ExtractJsonString(json, "state") ?? "disconnected";
                        string host = ExtractJsonString(json, "host") ?? "127.0.0.1";
                        int port = ExtractJsonInt(json, "port");
                        string version = ExtractJsonString(json, "ma2Version") ?? "";
                        string lastError = ExtractJsonString(json, "lastError") ?? "";
                        string prompt = ExtractJsonString(json, "prompt") ?? "";

                        _telnetState = state;
                        _telnetConnected = string.Equals(state, "connected", StringComparison.OrdinalIgnoreCase);
                        _telnetHost = string.IsNullOrEmpty(host) ? "127.0.0.1" : host;
                        _telnetPort = port > 0 ? port : 30000;
                        _telnetVersion = version;
                        _telnetLastError = lastError;

                        string stateKey = state + "|" + host;
                        if (stateKey != _lastLoggedTelnetState)
                        {
                            bool hadPrevious = !string.IsNullOrEmpty(_lastLoggedTelnetState);
                            string prevState = hadPrevious ? _lastLoggedTelnetState.Split('|')[0] : "";
                            _lastLoggedTelnetState = stateKey;
                            if (hadPrevious)
                            {
                                string hostText = string.IsNullOrEmpty(host) ? "127.0.0.1" : host;
                                AppendLog(
                                    _telnetConnected
                                        ? string.Format("[STATUS] grandMA2 connected ({0} {1})", hostText, prompt)
                                        : string.Format("[STATUS] grandMA2 Telnet: {0}", state)
                                );

                                bool meaningfulTransition =
                                    string.Equals(state, "connected", StringComparison.OrdinalIgnoreCase) ||
                                    (string.Equals(prevState, "connected", StringComparison.OrdinalIgnoreCase) &&
                                     string.Equals(state, "disconnected", StringComparison.OrdinalIgnoreCase));
                                if (meaningfulTransition)
                                {
                                    bool connectedNow = _telnetConnected;
                                    SafeInvoke(delegate
                                    {
                                        if (!Visible && !_isExiting)
                                        {
                                            ShowTrayNotification(
                                                connectedNow ? "grandMA2 Connected" : "grandMA2 Disconnected",
                                                connectedNow
                                                    ? ("Telnet active on " + hostText)
                                                    : "Telnet connection to grandMA2 lost.",
                                                connectedNow ? ToolTipIcon.Info : ToolTipIcon.Warning
                                            );
                                        }
                                    });
                                }
                            }
                        }
                    }
                }
                catch
                {
                    _telnetConnected = false;
                    _telnetState = "unreachable";
                }
                try
                {
                    HttpWebRequest dmxReq = (HttpWebRequest)WebRequest.Create(
                        string.Format("http://127.0.0.1:{0}/api/dmx/status", ServerPort)
                    );
                    dmxReq.Method = "GET";
                    dmxReq.Timeout = 1000;
                    using (HttpWebResponse dmxResp = (HttpWebResponse)dmxReq.GetResponse())
                    using (StreamReader dmxSr = new StreamReader(dmxResp.GetResponseStream(), Encoding.UTF8))
                    {
                        string dmxJson = dmxSr.ReadToEnd();
                        _artnetActive = ExtractJsonBool(dmxJson, "active");
                        _artnetUniverses = ExtractJsonInt(dmxJson, "universeCount");
                        _artnetDmxCount = ExtractJsonInt(dmxJson, "dmxPacketCount");
                        _artnetPollCount = ExtractJsonInt(dmxJson, "pollPacketCount");
                        _clientCount = ExtractJsonInt(dmxJson, "clientCount");
                    }
                }
                catch
                {
                    _artnetActive = false;
                    _artnetUniverses = 0;
                    _artnetDmxCount = 0;
                    _artnetPollCount = 0;
                    _clientCount = 0;
                }
                SafeInvoke(delegate
                {
                    RefreshPrimaryUrl();
                    UpdateStatusUi();
                });
            });
        }

        private static string ExtractJsonString(string json, string key)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : null;
        }

        private static bool ExtractJsonBool(string json, string key)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(true|false)");
            return m.Success && string.Equals(m.Groups[1].Value, "true", StringComparison.OrdinalIgnoreCase);
        }

        private static int ExtractJsonInt(string json, string key)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(\\d+)");
            int val;
            return m.Success && int.TryParse(m.Groups[1].Value, out val) ? val : 0;
        }

        private void UpdateStatusUi()
        {
            UpdateServerDetailText();

            if (_preparingRuntime)
            {
                _serverPill.Text = "SETUP";
                _serverPill.AccentColor = HubColors.Warning;
                _toggleBtn.Text = "Preparing...";
                _toggleBtn.ButtonStyle = HubButtonStyle.GhostOutline;
                _toggleBtn.Enabled = false;
                _restartBtn.Enabled = false;
                if (_menuToggleServer != null) _menuToggleServer.Text = "Preparing...";
            }
            else if (_serverRunning)
            {
                _serverPill.Text = "ONLINE";
                _serverPill.AccentColor = HubColors.Success;
                _toggleBtn.Text = "Stop Server";
                _toggleBtn.ButtonStyle = HubButtonStyle.DangerRed;
                _toggleBtn.Enabled = true;
                _restartBtn.Enabled = true;
                if (_menuToggleServer != null) _menuToggleServer.Text = "Stop Server";
            }
            else
            {
                _serverPill.Text = "STOPPED";
                _serverPill.AccentColor = HubColors.Danger;
                _toggleBtn.Text = "Start Server";
                _toggleBtn.ButtonStyle = HubButtonStyle.PullGreen;
                _toggleBtn.Enabled = true;
                _restartBtn.Enabled = true;
                if (_menuToggleServer != null) _menuToggleServer.Text = "Start Server";
            }

            if (_preparingRuntime)
            {
                _telnetPill.Text = "WAIT";
                _telnetPill.AccentColor = HubColors.Warning;
                _telnetDetailLabel.Text = "Extracting portable runtime...";
                _telnetDetailLabel.ForeColor = HubColors.TextMuted;

                _clientsPill.Text = "0 IDLE";
                _clientsPill.AccentColor = HubColors.TextMuted;
                _clientsDetailLabel.Text = "Starting HTTP server...";
                _clientsDetailLabel.ForeColor = HubColors.TextDim;

                _artnetPill.Text = "WAIT";
                _artnetPill.AccentColor = HubColors.Warning;
                _artnetDetailLabel.Text = "UDP 6454 · Preparing...";
                _artnetDetailLabel.ForeColor = HubColors.TextDim;

                SetTrayStatus(_iconAmber, "MA2 Focus Server — Preparing...");
            }
            else if (!_serverRunning)
            {
                _telnetPill.Text = "OFFLINE";
                _telnetPill.AccentColor = HubColors.Danger;
                _telnetDetailLabel.Text = "Server stopped";
                _telnetDetailLabel.ForeColor = HubColors.TextDim;

                _clientsPill.Text = "OFFLINE";
                _clientsPill.AccentColor = HubColors.Danger;
                _clientsDetailLabel.Text = "Server stopped";
                _clientsDetailLabel.ForeColor = HubColors.TextDim;

                _artnetPill.Text = "OFFLINE";
                _artnetPill.AccentColor = HubColors.Danger;
                _artnetDetailLabel.Text = "UDP 6454 · Server stopped";
                _artnetDetailLabel.ForeColor = HubColors.TextDim;

                SetTrayStatus(_iconRed, "MA2 Focus Server — Stopped");
            }
            else
            {
                // Card 3: Active Clients
                if (_clientCount > 0)
                {
                    _clientsPill.Text = string.Format("{0} LIVE", _clientCount);
                    _clientsPill.AccentColor = HubColors.Success;
                    _clientsDetailLabel.Text = _clientCount == 1
                        ? "1 remote session active"
                        : string.Format("{0} remote sessions active", _clientCount);
                    _clientsDetailLabel.ForeColor = HubColors.Success;
                }
                else
                {
                    _clientsPill.Text = "0 IDLE";
                    _clientsPill.AccentColor = HubColors.TextMuted;
                    _clientsDetailLabel.Text = "No client connected yet";
                    _clientsDetailLabel.ForeColor = HubColors.TextMuted;
                }

                // Card 4: Art-Net DMX
                if (_artnetActive)
                {
                    _artnetPill.Text = "LIVE";
                    _artnetPill.AccentColor = HubColors.Success;
                    _artnetDetailLabel.Text = string.Format("UDP 6454 · {0} {1}", _artnetUniverses, _artnetUniverses == 1 ? "universe" : "universes");
                    _artnetDetailLabel.ForeColor = HubColors.Success;
                }
                else if (_artnetPollCount > 0 && _artnetDmxCount == 0)
                {
                    _artnetPill.Text = "POLL ONLY";
                    _artnetPill.AccentColor = HubColors.Warning;
                    _artnetDetailLabel.Text = "Enable Art-Net OutputBroadcast";
                    _artnetDetailLabel.ForeColor = HubColors.Warning;
                }
                else
                {
                    _artnetPill.Text = "STANDBY";
                    _artnetPill.AccentColor = HubColors.TextMuted;
                    _artnetDetailLabel.Text = "UDP 6454 · No ArtDmx frames";
                    _artnetDetailLabel.ForeColor = HubColors.TextMuted;
                }

                // Card 2: grandMA2 Telnet
                string hostPort = string.Format("{0}:{1}", _telnetHost, _telnetPort);
                if (_telnetConnected)
                {
                    _telnetPill.Text = "CONNECTED";
                    _telnetPill.AccentColor = HubColors.Success;
                    _telnetDetailLabel.Text = string.IsNullOrEmpty(_telnetVersion)
                        ? hostPort
                        : string.Format("{0} · v{1}", hostPort, _telnetVersion);
                    _telnetDetailLabel.ForeColor = HubColors.Success;
                    SetTrayStatus(_iconGreen, string.Format("MA2 Focus — MA2 OK · {0} {1}", _clientCount, _clientCount == 1 ? "client" : "clients"));
                }
                else if (_telnetState == "reconnecting" || _telnetState == "connecting")
                {
                    _telnetPill.Text = "CONNECTING";
                    _telnetPill.AccentColor = HubColors.Warning;
                    _telnetDetailLabel.Text = "Connecting " + hostPort + "...";
                    _telnetDetailLabel.ForeColor = HubColors.Warning;
                    SetTrayStatus(_iconAmber, "MA2 Focus — Server ON · MA2 connecting");
                }
                else
                {
                    _telnetPill.Text = "RETRYING";
                    _telnetPill.AccentColor = HubColors.Warning;
                    _telnetDetailLabel.Text = !string.IsNullOrEmpty(_telnetLastError)
                        ? _telnetLastError
                        : ("Retrying " + hostPort + "...");
                    _telnetDetailLabel.ForeColor = HubColors.TextMuted;
                    SetTrayStatus(_iconAmber, "MA2 Focus — Server ON · MA2 retrying");
                }
            }
        }

        private void SetTrayStatus(Icon icon, string tooltip)
        {
            if (tooltip.Length > 63) tooltip = tooltip.Substring(0, 63);
            if (_trayIcon == null) return;
            if (!ReferenceEquals(_currentTrayIcon, icon))
            {
                _currentTrayIcon = icon;
                _trayIcon.Icon = icon;
            }
            if (!string.Equals(_currentTrayTooltip, tooltip, StringComparison.Ordinal))
            {
                _currentTrayTooltip = tooltip;
                _trayIcon.Text = tooltip;
            }
        }

        private void ShowTrayNotification(string title, string text, ToolTipIcon icon)
        {
            if (_trayIcon == null || _isExiting) return;
            DateTime now = DateTime.UtcNow;
            if ((now - _lastNotifyUtc).TotalSeconds < 8) return;
            _lastNotifyUtc = now;
            _trayIcon.ShowBalloonTip(2500, title, text, icon);
        }

        private void AppendLog(string message)
        {
            string line = string.Format("[{0}] {1}", DateTime.Now.ToString("HH:mm:ss"), message);
            SafeInvoke(delegate
            {
                _logLines.Enqueue(line);
                while (_logLines.Count > MaxLogLines)
                {
                    _logLines.Dequeue();
                }
                _logBox.Text = string.Join(Environment.NewLine, _logLines.ToArray());
                _logBox.SelectionStart = _logBox.TextLength;
                _logBox.ScrollToCaret();
            });
        }

        private void OpenBrowser()
        {
            try
            {
                Process.Start(string.Format("http://127.0.0.1:{0}", ServerPort));
            }
            catch (Exception ex)
            {
                AppendLog("[ERROR] Failed to open browser: " + ex.Message);
            }
        }

        private void CopyPrimaryUrl()
        {
            try
            {
                RefreshPrimaryUrl();
                Clipboard.SetText(_primaryLanUrl);
                AppendLog("[INFO] URL copied: " + _primaryLanUrl);
            }
            catch (Exception ex)
            {
                AppendLog("[ERROR] Failed to copy URL: " + ex.Message);
            }
        }

        private void HideToTray()
        {
            Hide();
            if (!_shownTrayBalloon && _trayIcon != null)
            {
                _shownTrayBalloon = true;
                _trayIcon.ShowBalloonTip(
                    2200,
                    "MA2 Focus Server",
                    "Server is still running in the System Tray. Double-click the icon to open.",
                    ToolTipIcon.Info
                );
            }
        }

        private void ShowFromTray()
        {
            _allowInitialShow = true;
            _lastShownUtc = DateTime.UtcNow;
            Show();
            if (WindowState == FormWindowState.Minimized)
            {
                WindowState = FormWindowState.Normal;
            }
            // Brief TopMost nudge + SetForegroundWindow ensures the control window
            // reliably rises above grandMA2 onPC or other active desktop windows.
            TopMost = true;
            TopMost = false;
            BringToFront();
            Activate();
            if (IsHandleCreated) NativeMessages.SetForegroundWindow(Handle);
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (!_isExiting && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                HideToTray();
                return;
            }
            CleanupAndShutdown();
        }

        private void ExitApp()
        {
            _isExiting = true;
            CleanupAndShutdown();
            Application.Exit();
        }

        private void CleanupAndShutdown()
        {
            if (_pollTimer != null)
            {
                _pollTimer.Stop();
            }
            StopServer();
            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
                _trayIcon = null;
            }
            if (_trayMenu != null)
            {
                _trayMenu.Dispose();
                _trayMenu = null;
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (_pollTimer != null) _pollTimer.Dispose();
                if (_iconGreen != null) _iconGreen.Dispose();
                if (_iconAmber != null) _iconAmber.Dispose();
                if (_iconRed != null) _iconRed.Dispose();
                if (_baseIcon != null) _baseIcon.Dispose();
                if (_brandBitmap != null) _brandBitmap.Dispose();
            }
            base.Dispose(disposing);
        }

        private void SafeInvoke(MethodInvoker action)
        {
            if (IsDisposed || !IsHandleCreated) return;
            try
            {
                if (InvokeRequired) BeginInvoke(action);
                else action();
            }
            catch
            {
                // ignore form disposed during shutdown
            }
        }
    }
}
