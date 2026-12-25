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
            CornerRadius = 5;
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

    class HubTextBox : Control
    {
        private readonly TextBox _inner;
        private readonly Label _eyeBtn;
        private bool _focused;
        private bool _isPassword;
        private bool _revealed;

        public override string Text
        {
            get { return _inner.Text; }
            set { _inner.Text = value ?? ""; }
        }

        public bool UsePassword
        {
            get { return _isPassword; }
            set
            {
                _isPassword = value;
                _inner.UseSystemPasswordChar = value && !_revealed;
                if (_eyeBtn != null) _eyeBtn.Visible = value;
                LayoutInner();
            }
        }

        public int CornerRadius { get; set; }

        public HubTextBox()
        {
            CornerRadius = 4;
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
            Cursor = Cursors.IBeam;

            _inner = new TextBox();
            _inner.BorderStyle = BorderStyle.None;
            _inner.BackColor = HubColors.InputBg;
            _inner.ForeColor = HubColors.TextBright;
            _inner.Font = new Font("Consolas", 9.5F, FontStyle.Regular);
            _inner.GotFocus += delegate { _focused = true; Invalidate(); };
            _inner.LostFocus += delegate { _focused = false; Invalidate(); };
            Controls.Add(_inner);

            _eyeBtn = new Label();
            _eyeBtn.Text = "Show";
            _eyeBtn.Font = new Font("Segoe UI", 7F, FontStyle.Bold);
            _eyeBtn.ForeColor = HubColors.TextDim;
            _eyeBtn.BackColor = HubColors.InputBg;
            _eyeBtn.TextAlign = ContentAlignment.MiddleCenter;
            _eyeBtn.Cursor = Cursors.Hand;
            _eyeBtn.Visible = false;
            _eyeBtn.MouseEnter += delegate { _eyeBtn.ForeColor = HubColors.Accent; };
            _eyeBtn.MouseLeave += delegate { _eyeBtn.ForeColor = _revealed ? HubColors.Accent : HubColors.TextDim; };
            _eyeBtn.Click += delegate
            {
                _revealed = !_revealed;
                _inner.UseSystemPasswordChar = _isPassword && !_revealed;
                _eyeBtn.Text = _revealed ? "Hide" : "Show";
                _eyeBtn.ForeColor = _revealed ? HubColors.Accent : HubColors.TextDim;
                _inner.Focus();
            };
            Controls.Add(_eyeBtn);

            Click += delegate { _inner.Focus(); };
            Size = new Size(180, 34);
            LayoutInner();
        }

        private void LayoutInner()
        {
            if (_inner == null) return;
            int rightPad = _isPassword ? 44 : 10;
            int innerW = Math.Max(20, Width - 12 - rightPad);
            int innerH = _inner.PreferredHeight;
            _inner.Location = new Point(11, Math.Max(4, (Height - innerH) / 2));
            _inner.Size = new Size(innerW, innerH);
            if (_eyeBtn != null)
            {
                _eyeBtn.Location = new Point(Width - 40, 4);
                _eyeBtn.Size = new Size(34, Math.Max(12, Height - 8));
            }
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            LayoutInner();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            Color border = _focused ? HubColors.Accent : Color.FromArgb(62, 62, 66);
            using (GraphicsPath path = HubDraw.RoundedRect(rect, CornerRadius))
            {
                using (SolidBrush fill = new SolidBrush(HubColors.InputBg))
                {
                    e.Graphics.FillPath(fill, path);
                }
                using (Pen pen = new Pen(border, _focused ? 1.5f : 1f))
                {
                    e.Graphics.DrawPath(pen, path);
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
            CornerRadius = 4;
            Cursor = Cursors.Hand;
            Font = new Font("Segoe UI", 8.5F, FontStyle.Bold);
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
                    bg = _pressed
                        ? Color.FromArgb(217, 168, 22)
                        : (_hover ? Color.FromArgb(253, 224, 71) : Color.FromArgb(250, 204, 21));
                    border = _hover ? Color.FromArgb(254, 240, 138) : Color.FromArgb(250, 204, 21);
                    fg = Color.FromArgb(14, 14, 16);
                    break;
                case HubButtonStyle.PullGreen:
                    bg = _pressed ? Color.FromArgb(15, 48, 30) : (_hover ? Color.FromArgb(20, 62, 40) : Color.FromArgb(14, 38, 25));
                    border = _hover ? Color.FromArgb(52, 211, 153) : Color.FromArgb(30, 96, 62);
                    fg = Color.FromArgb(167, 243, 208);
                    break;
                case HubButtonStyle.SendBlue:
                    bg = _pressed ? Color.FromArgb(18, 38, 72) : (_hover ? Color.FromArgb(24, 52, 96) : Color.FromArgb(16, 30, 56));
                    border = _hover ? Color.FromArgb(96, 165, 250) : Color.FromArgb(40, 74, 132);
                    fg = Color.FromArgb(191, 219, 254);
                    break;
                case HubButtonStyle.DangerRed:
                    bg = _pressed ? Color.FromArgb(68, 22, 22) : (_hover ? Color.FromArgb(88, 28, 28) : Color.FromArgb(52, 18, 18));
                    border = _hover ? Color.FromArgb(248, 113, 113) : Color.FromArgb(120, 42, 42);
                    fg = Color.FromArgb(254, 202, 202);
                    break;
                default:
                    bg = _pressed ? Color.FromArgb(26, 26, 29) : (_hover ? Color.FromArgb(46, 46, 51) : Color.FromArgb(34, 34, 38));
                    border = _hover ? Color.FromArgb(84, 84, 92) : Color.FromArgb(58, 58, 64);
                    fg = _hover ? Color.FromArgb(255, 255, 255) : Color.FromArgb(228, 228, 231);
                    break;
            }

            if (!Enabled)
            {
                bg = Color.FromArgb(22, 22, 24);
                border = Color.FromArgb(40, 40, 44);
                fg = Color.FromArgb(92, 92, 98);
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
            int radius = 4;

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

    static class ObsidianColors
    {
        public static readonly Color Bg = Color.FromArgb(11, 11, 12);              // #0b0b0c
        public static readonly Color MetricsBg = Color.FromArgb(16, 16, 18);       // #101012
        public static readonly Color LogBg = Color.FromArgb(8, 8, 9);              // #080809
        public static readonly Color WellBg = Color.FromArgb(20, 20, 22);          // #141416
        public static readonly Color WellBorder = Color.FromArgb(40, 40, 44);      // #28282c
        public static readonly Color SegBg = Color.FromArgb(28, 28, 31);           // #1c1c1f
        public static readonly Color SegHover = Color.FromArgb(42, 42, 46);        // #2a2a2e
        public static readonly Color SegBorder = Color.FromArgb(48, 48, 52);       // #303034
        public static readonly Color OuterBorder = Color.FromArgb(36, 36, 40);     // #242428
        public static readonly Color Divider = Color.FromArgb(31, 31, 35);         // #1f1f23
        public static readonly Color PillDark = Color.FromArgb(34, 34, 37);        // #222225
        public static readonly Color PillDarkHover = Color.FromArgb(46, 46, 50);   // #2e2e32
        public static readonly Color PillDarkBorder = Color.FromArgb(56, 56, 62);  // #38383e
        public static readonly Color Yellow = Color.FromArgb(250, 204, 21);        // #facc15
        public static readonly Color YellowHover = Color.FromArgb(253, 224, 71);   // #fde047
        public static readonly Color YellowText = Color.FromArgb(253, 224, 71);    // #fde047
        public static readonly Color Emerald = Color.FromArgb(52, 211, 153);       // #34d399
        public static readonly Color Amber = Color.FromArgb(251, 191, 36);         // #fbbf24
        public static readonly Color AmberSoft = Color.FromArgb(252, 211, 77);     // #fcd34d
        public static readonly Color TextBright = Color.FromArgb(255, 255, 255);   // #ffffff
        public static readonly Color Text = Color.FromArgb(228, 228, 231);         // #e4e4e7
        public static readonly Color TextSecondary = Color.FromArgb(161, 161, 170);// #a1a1aa
        public static readonly Color TextDim = Color.FromArgb(113, 113, 122);      // #71717a
        public static readonly Color TextFaint = Color.FromArgb(82, 82, 91);       // #52525b
    }

    class ObsidianSurfacePanel : Panel
    {
        public ObsidianSurfacePanel()
        {
            DoubleBuffered = true;
            ResizeRedraw = true;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw |
                ControlStyles.UserPaint,
                true
            );
        }
    }

    class ObsidianPillButton : Control
    {
        private bool _isPrimary;
        private bool _hover;
        private bool _pressed;

        public bool IsPrimary
        {
            get { return _isPrimary; }
            set { _isPrimary = value; Invalidate(); }
        }

        public ObsidianPillButton()
        {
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
            if (e.Button == MouseButtons.Left && Enabled)
            {
                _pressed = true;
                Invalidate();
            }
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (_pressed)
            {
                _pressed = false;
                Invalidate();
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            int radius = rect.Height / 2;

            Color bg;
            Color border;
            Color fg;
            if (!Enabled)
            {
                bg = ObsidianColors.WellBg;
                border = ObsidianColors.WellBorder;
                fg = ObsidianColors.TextFaint;
            }
            else if (_isPrimary)
            {
                bg = _pressed ? Color.FromArgb(234, 179, 8) : (_hover ? ObsidianColors.YellowHover : ObsidianColors.Yellow);
                border = ObsidianColors.YellowHover;
                fg = Color.FromArgb(9, 9, 11);
            }
            else
            {
                bg = _pressed ? Color.FromArgb(28, 28, 30) : (_hover ? ObsidianColors.PillDarkHover : ObsidianColors.PillDark);
                border = _hover ? Color.FromArgb(78, 78, 84) : ObsidianColors.PillDarkBorder;
                fg = ObsidianColors.Text;
            }

            using (GraphicsPath path = HubDraw.RoundedRect(rect, radius))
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

            TextRenderer.DrawText(
                g,
                Text,
                Font,
                new Rectangle(0, 0, Width, Height),
                fg,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix
            );
        }
    }

    class ObsidianSegmentedBar : Control
    {
        private readonly string[] _labels = new string[] { "Copy", "QR", "Open" };
        private readonly int[] _widths = new int[] { 48, 38, 50 };
        private int _hoverIdx = -1;
        private int _pressedIdx = -1;
        private bool _copyActive;
        private bool _actionsEnabled = true;

        public event EventHandler CopyClicked;
        public event EventHandler QrClicked;
        public event EventHandler OpenClicked;

        public bool CopyFlash
        {
            get { return _copyActive; }
            set { _copyActive = value; Invalidate(); }
        }

        public bool ActionsEnabled
        {
            get { return _actionsEnabled; }
            set { _actionsEnabled = value; Invalidate(); }
        }

        public ObsidianSegmentedBar()
        {
            Cursor = Cursors.Hand;
            Font = new Font("Segoe UI", 8F, FontStyle.Bold);
            Size = new Size(136, 30);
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

        private int HitTestIndex(int x)
        {
            int cur = 0;
            for (int i = 0; i < _widths.Length; i++)
            {
                if (x >= cur && x < cur + _widths[i]) return i;
                cur += _widths[i];
            }
            return -1;
        }

        private bool IsSegmentEnabled(int idx)
        {
            // QR & Copy remain usable for inspecting target URL; Open needs running server
            if (idx == 2) return _actionsEnabled;
            return true;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            int idx = HitTestIndex(e.X);
            if (idx != _hoverIdx)
            {
                _hoverIdx = idx;
                Cursor = (idx >= 0 && IsSegmentEnabled(idx)) ? Cursors.Hand : Cursors.Default;
                Invalidate();
            }
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            _hoverIdx = -1;
            _pressedIdx = -1;
            Invalidate();
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left) return;
            int idx = HitTestIndex(e.X);
            if (idx >= 0 && IsSegmentEnabled(idx))
            {
                _pressedIdx = idx;
                Invalidate();
            }
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            int pressed = _pressedIdx;
            _pressedIdx = -1;
            Invalidate();
            if (pressed >= 0 && pressed == HitTestIndex(e.X) && IsSegmentEnabled(pressed))
            {
                if (pressed == 0 && CopyClicked != null) CopyClicked(this, EventArgs.Empty);
                else if (pressed == 1 && QrClicked != null) QrClicked(this, EventArgs.Empty);
                else if (pressed == 2 && OpenClicked != null) OpenClicked(this, EventArgs.Empty);
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            Rectangle outer = new Rectangle(0, 0, Width - 1, Height - 1);
            using (GraphicsPath clip = HubDraw.RoundedRect(outer, 6))
            {
                using (SolidBrush bg = new SolidBrush(ObsidianColors.SegBg))
                {
                    g.FillPath(bg, clip);
                }

                GraphicsState st = g.Save();
                g.SetClip(clip);

                int x = 0;
                for (int i = 0; i < _labels.Length; i++)
                {
                    int w = _widths[i];
                    bool segEnabled = IsSegmentEnabled(i);
                    Rectangle segRect = new Rectangle(x, 0, w, Height);

                    if (segEnabled && (_pressedIdx == i || _hoverIdx == i))
                    {
                        Color hbg = _pressedIdx == i ? Color.FromArgb(52, 52, 56) : ObsidianColors.SegHover;
                        using (SolidBrush hb = new SolidBrush(hbg))
                        {
                            g.FillRectangle(hb, segRect);
                        }
                    }

                    string text = (i == 0 && _copyActive) ? "OK" : _labels[i];
                    Color fg;
                    if (!segEnabled) fg = ObsidianColors.TextFaint;
                    else if (i == 0 && _copyActive) fg = ObsidianColors.Emerald;
                    else if (i == 1) fg = ObsidianColors.YellowText;
                    else fg = ObsidianColors.Text;

                    TextRenderer.DrawText(
                        g,
                        text,
                        Font,
                        segRect,
                        fg,
                        TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix
                    );

                    if (i < _labels.Length - 1)
                    {
                        using (Pen div = new Pen(ObsidianColors.SegBorder, 1f))
                        {
                            g.DrawLine(div, x + w, 0, x + w, Height);
                        }
                    }
                    x += w;
                }

                g.Restore(st);
                using (Pen border = new Pen(ObsidianColors.SegBorder, 1f))
                {
                    g.DrawPath(border, clip);
                }
            }
        }
    }

    class ObsidianTextLink : Control
    {
        private bool _hover;
        private bool _active;
        private bool _primaryTone;
        private string _suffix = "";

        public bool Active
        {
            get { return _active; }
            set { _active = value; Invalidate(); }
        }

        public bool PrimaryTone
        {
            get { return _primaryTone; }
            set { _primaryTone = value; Invalidate(); }
        }

        public string Suffix
        {
            get { return _suffix; }
            set
            {
                _suffix = value ?? "";
                UpdateAutoWidth();
                Invalidate();
            }
        }

        public ObsidianTextLink()
        {
            Cursor = Cursors.Hand;
            Font = new Font("Segoe UI", 8.25F, FontStyle.Regular);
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
            Size = new Size(48, 24);
        }

        private void UpdateAutoWidth()
        {
            int w1 = TextRenderer.MeasureText(Text ?? "", Font, new Size(200, 24), TextFormatFlags.NoPadding | TextFormatFlags.SingleLine).Width;
            int w2 = string.IsNullOrEmpty(_suffix)
                ? 0
                : TextRenderer.MeasureText(_suffix, Font, new Size(100, 24), TextFormatFlags.NoPadding | TextFormatFlags.SingleLine).Width;
            Width = w1 + w2 + 8;
        }

        protected override void OnTextChanged(EventArgs e)
        {
            base.OnTextChanged(e);
            UpdateAutoWidth();
            Invalidate();
        }

        protected override void OnFontChanged(EventArgs e)
        {
            base.OnFontChanged(e);
            UpdateAutoWidth();
            Invalidate();
        }

        protected override void OnEnabledChanged(EventArgs e)
        {
            base.OnEnabledChanged(e);
            Cursor = Enabled ? Cursors.Hand : Cursors.Default;
            Invalidate();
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
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            Color fg;
            if (!Enabled) fg = ObsidianColors.TextFaint;
            else if (_active) fg = ObsidianColors.YellowText;
            else if (_hover) fg = ObsidianColors.TextBright;
            else if (_primaryTone) fg = ObsidianColors.Text;
            else fg = ObsidianColors.TextSecondary;

            int w1 = TextRenderer.MeasureText(Text ?? "", Font, new Size(200, Height), TextFormatFlags.NoPadding | TextFormatFlags.SingleLine).Width;
            Rectangle r1 = new Rectangle(2, 0, w1 + 2, Height);
            TextRenderer.DrawText(
                g,
                Text ?? "",
                Font,
                r1,
                fg,
                TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix
            );

            if (!string.IsNullOrEmpty(_suffix))
            {
                Color sfg = _active ? ObsidianColors.YellowText : (_hover && Enabled ? ObsidianColors.TextSecondary : ObsidianColors.TextFaint);
                Rectangle r2 = new Rectangle(2 + w1, 0, Math.Max(0, Width - w1 - 2), Height);
                TextRenderer.DrawText(
                    g,
                    _suffix,
                    Font,
                    r2,
                    sfg,
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix
                );
            }
        }
    }

    public class TrayControlForm : Form
    {
        private const int DefaultServerPort = 3000;
        private const int WinWidth = 520;
        private const int WinHeightCollapsed = 286;
        private const int WinHeightExpanded = 446;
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
        private bool _bindAdapterOnly;
        private int _serverPort = DefaultServerPort;
        private string _ma2Host = "127.0.0.1";
        private int _ma2Port = 30000;
        private string _ma2User = "administrator";
        private string _ma2Pass = "admin";
        private string _configPath;
        private bool _serverRunning;
        private bool _telnetConnected;
        private string _telnetState = "disconnected";
        private string _telnetHost = "127.0.0.1";
        private int _telnetPort = 30000;
        private string _telnetVersion = "";
        private string _telnetLastError = "";
        private bool _showSyncing;
        private string _showfileName = "";
        private int _showFixtureCount;
        private int _showPatchFixtureCount;
        private int _showGroupCount;
        private int _showPresetCount;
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

        private string _appVersion = "v1.3.1";
        private bool _logExpanded;
        private System.Windows.Forms.Timer _copyFlashTimer;

        private ObsidianSurfacePanel _heroPanel;
        private Color _heroDotColor = ObsidianColors.TextDim;
        private string _heroTitle = "Stopped";
        private string _heroSub = "Server is offline — click Start to resume";
        private ObsidianPillButton _heroCtaBtn;

        private ObsidianSurfacePanel _urlWellPanel;
        private bool _adapterHover;
        private bool _urlHover;
        private string _adapterPrefix = "Auto";
        private string _adapterModeTag = " · All LAN ▾";
        private bool _adapterLockedHighlight;
        private ObsidianSegmentedBar _urlActionsBar;

        private ObsidianSurfacePanel _metricsStrip;
        private string _metricMa2 = "Offline";
        private Color _metricMa2Color = ObsidianColors.TextDim;
        private string _metricDmx = "Offline";
        private Color _metricDmxColor = ObsidianColors.TextDim;
        private string _metricClients = "—";
        private Color _metricClientsColor = ObsidianColors.TextDim;
        private string _metricShow = "—";
        private Color _metricShowColor = ObsidianColors.TextDim;

        private ObsidianTextLink _resyncLink;
        private ObsidianTextLink _restartLink;
        private ObsidianTextLink _logLink;
        private ObsidianTextLink _settingsLink;
        private ObsidianTextLink _hideLink;
        private ObsidianTextLink _clearLogLink;
        private Panel _logDrawer;
        private TextBox _logBox;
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
            _configPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "VirtualGrandMA2",
                "config.json"
            );
            LoadConfig();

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

        private string ReadEmbeddedVersion()
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("Vma2Version.txt"))
                {
                    if (s == null) return "v1.3.1";
                    using (StreamReader sr = new StreamReader(s, Encoding.UTF8))
                    {
                        string ver = sr.ReadToEnd().Trim();
                        return string.IsNullOrEmpty(ver) ? "v1.3.1" : ver;
                    }
                }
            }
            catch
            {
                return "v1.3.1";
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
            _appVersion = ReadEmbeddedVersion();

            Text = "MA2 Focus Server";
            Icon = _baseIcon != null ? _baseIcon : _iconAmber;
            FormBorderStyle = FormBorderStyle.None;
            BackColor = ObsidianColors.Bg;
            ForeColor = ObsidianColors.Text;
            Font = new Font("Segoe UI", 9F, FontStyle.Regular);
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = new Size(WinWidth, WinHeightCollapsed);
            MinimumSize = new Size(WinWidth, WinHeightCollapsed);
            MaximumSize = new Size(WinWidth, WinHeightCollapsed);
            StartPosition = FormStartPosition.CenterScreen;
            DoubleBuffered = true;

            _copyFlashTimer = new System.Windows.Forms.Timer();
            _copyFlashTimer.Interval = 1200;
            _copyFlashTimer.Tick += delegate
            {
                _copyFlashTimer.Stop();
                if (_urlActionsBar != null) _urlActionsBar.CopyFlash = false;
            };

            Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen borderPen = new Pen(ObsidianColors.OuterBorder, 1))
                {
                    e.Graphics.DrawRectangle(borderPen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
                }
            };

            // ── Minimal Obsidian Title Bar (36px) ────────────────────────────
            Panel titleBar = new Panel();
            titleBar.Location = new Point(1, 1);
            titleBar.Size = new Size(WinWidth - 2, 36);
            titleBar.BackColor = ObsidianColors.Bg;
            AttachWindowDrag(titleBar);
            Controls.Add(titleBar);

            PictureBox miniIcon = new PictureBox();
            miniIcon.Location = new Point(16, 10);
            miniIcon.Size = new Size(16, 16);
            miniIcon.SizeMode = PictureBoxSizeMode.Zoom;
            miniIcon.BackColor = Color.Transparent;
            if (_brandBitmap != null) miniIcon.Image = _brandBitmap;
            AttachWindowDrag(miniIcon);
            titleBar.Controls.Add(miniIcon);

            Label winTitle = new Label();
            winTitle.Text = "MA2 Focus Server";
            winTitle.Font = new Font("Segoe UI", 8.5F, FontStyle.Bold);
            winTitle.ForeColor = ObsidianColors.Text;
            winTitle.Location = new Point(38, 10);
            winTitle.AutoSize = true;
            winTitle.BackColor = Color.Transparent;
            AttachWindowDrag(winTitle);
            titleBar.Controls.Add(winTitle);

            Label verLabel = new Label();
            verLabel.Text = _appVersion;
            verLabel.Font = new Font("Consolas", 7.5F, FontStyle.Regular);
            verLabel.ForeColor = ObsidianColors.TextFaint;
            verLabel.Location = new Point(winTitle.Left + winTitle.PreferredWidth + 6, 11);
            verLabel.AutoSize = true;
            verLabel.BackColor = Color.Transparent;
            AttachWindowDrag(verLabel);
            titleBar.Controls.Add(verLabel);

            HubTitleButton btnMin = new HubTitleButton();
            btnMin.Location = new Point(WinWidth - 78, 0);
            btnMin.Size = new Size(38, 34);
            btnMin.IsCloseButton = false;
            btnMin.Click += delegate { HideToTray(); };
            titleBar.Controls.Add(btnMin);

            HubTitleButton btnClose = new HubTitleButton();
            btnClose.Location = new Point(WinWidth - 40, 0);
            btnClose.Size = new Size(38, 34);
            btnClose.IsCloseButton = true;
            btnClose.Click += delegate { HideToTray(); };
            titleBar.Controls.Add(btnClose);

            // ── Hero Status Header ───────────────────────────────────────────
            _heroPanel = new ObsidianSurfacePanel();
            _heroPanel.Location = new Point(1, 37);
            _heroPanel.Size = new Size(WinWidth - 2, 74);
            _heroPanel.BackColor = ObsidianColors.Bg;
            _heroPanel.Paint += delegate(object s, PaintEventArgs e)
            {
                Graphics g = e.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

                // Soft glowing 10px status dot
                int dotCx = 29;
                int dotCy = 26;
                if (_heroDotColor != ObsidianColors.TextDim)
                {
                    using (GraphicsPath halo = new GraphicsPath())
                    {
                        halo.AddEllipse(dotCx - 12, dotCy - 12, 24, 24);
                        using (PathGradientBrush pgb = new PathGradientBrush(halo))
                        {
                            pgb.CenterColor = HubDraw.WithAlpha(_heroDotColor, 105);
                            pgb.SurroundColors = new Color[] { Color.Transparent };
                            g.FillPath(pgb, halo);
                        }
                    }
                }
                using (SolidBrush db = new SolidBrush(_heroDotColor))
                {
                    g.FillEllipse(db, dotCx - 5, dotCy - 5, 10, 10);
                }

                int ctaLeft = _heroCtaBtn != null ? _heroCtaBtn.Left : (WinWidth - 130);
                int textMaxW = Math.Max(120, ctaLeft - 44 - 16);

                using (Font titleFont = new Font("Segoe UI", 18.5F, FontStyle.Bold))
                {
                    Rectangle titleRect = new Rectangle(43, 8, textMaxW, 34);
                    TextRenderer.DrawText(
                        g,
                        _heroTitle,
                        titleFont,
                        titleRect,
                        ObsidianColors.TextBright,
                        TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix
                    );
                }

                using (Font subFont = new Font("Consolas", 8.25F, FontStyle.Regular))
                {
                    Rectangle subRect = new Rectangle(44, 42, textMaxW, 20);
                    TextRenderer.DrawText(
                        g,
                        _heroSub,
                        subFont,
                        subRect,
                        ObsidianColors.TextSecondary,
                        TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix
                    );
                }
            };
            AttachWindowDrag(_heroPanel);
            Controls.Add(_heroPanel);

            _heroCtaBtn = new ObsidianPillButton();
            _heroCtaBtn.Text = "Start Server";
            _heroCtaBtn.IsPrimary = true;
            _heroCtaBtn.Size = new Size(112, 34);
            _heroCtaBtn.Location = new Point(WinWidth - 2 - 24 - 112, 20);
            _heroCtaBtn.Click += delegate
            {
                if (_serverRunning) StopServer();
                else EnsureRuntimeAndStart();
            };
            _heroPanel.Controls.Add(_heroCtaBtn);

            // ── Single Clean URL Well ────────────────────────────────────────
            _urlWellPanel = new ObsidianSurfacePanel();
            _urlWellPanel.Location = new Point(24, 118);
            _urlWellPanel.Size = new Size(WinWidth - 48, 56);
            _urlWellPanel.BackColor = ObsidianColors.Bg;
            _urlWellPanel.Paint += delegate(object s, PaintEventArgs e)
            {
                Graphics g = e.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

                Rectangle box = new Rectangle(0, 0, _urlWellPanel.Width - 1, _urlWellPanel.Height - 1);
                using (GraphicsPath path = HubDraw.RoundedRect(box, 8))
                {
                    using (SolidBrush bg = new SolidBrush(ObsidianColors.WellBg))
                    {
                        g.FillPath(bg, path);
                    }
                    using (Pen pen = new Pen(ObsidianColors.WellBorder, 1f))
                    {
                        g.DrawPath(pen, path);
                    }
                }

                int leftMaxW = Math.Max(120, _urlActionsBar.Left - 24);
                using (Font metaFont = new Font("Segoe UI", 7.75F, FontStyle.Regular))
                {
                    string prefix = _adapterPrefix ?? "";
                    int pw = TextRenderer.MeasureText(prefix, metaFont, new Size(leftMaxW, 16), TextFormatFlags.NoPadding | TextFormatFlags.SingleLine).Width;
                    Color prefixColor = _adapterHover ? ObsidianColors.Text : ObsidianColors.TextDim;
                    TextRenderer.DrawText(
                        g,
                        prefix,
                        metaFont,
                        new Rectangle(14, 10, Math.Min(pw + 2, leftMaxW), 16),
                        prefixColor,
                        TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix
                    );

                    int tagX = 14 + Math.Min(pw, leftMaxW);
                    int tagMaxW = Math.Max(0, leftMaxW - Math.Min(pw, leftMaxW));
                    if (tagMaxW > 10)
                    {
                        Color tagColor = _adapterLockedHighlight
                            ? (_adapterHover ? ObsidianColors.YellowHover : Color.FromArgb(234, 198, 52))
                            : (_adapterHover ? ObsidianColors.Text : ObsidianColors.TextSecondary);
                        TextRenderer.DrawText(
                            g,
                            _adapterModeTag,
                            metaFont,
                            new Rectangle(tagX, 10, tagMaxW, 16),
                            tagColor,
                            TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix
                        );
                    }
                }

                using (Font urlFont = new Font("Consolas", 10.5F, FontStyle.Bold))
                {
                    Color urlColor = !_serverRunning
                        ? ObsidianColors.TextDim
                        : (_urlHover ? ObsidianColors.TextBright : ObsidianColors.Text);
                    TextRenderer.DrawText(
                        g,
                        _primaryLanUrl,
                        urlFont,
                        new Rectangle(14, 27, leftMaxW, 22),
                        urlColor,
                        TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix
                    );
                }
            };
            _urlWellPanel.MouseMove += delegate(object s, MouseEventArgs e)
            {
                bool overLeft = e.X < _urlActionsBar.Left - 6;
                bool overMeta = overLeft && e.Y < 26;
                bool overUrl = overLeft && e.Y >= 26;
                if (overMeta != _adapterHover || overUrl != _urlHover)
                {
                    _adapterHover = overMeta;
                    _urlHover = overUrl;
                    _urlWellPanel.Cursor = overLeft ? Cursors.Hand : Cursors.Default;
                    _urlWellPanel.Invalidate();
                }
            };
            _urlWellPanel.MouseLeave += delegate
            {
                if (_adapterHover || _urlHover)
                {
                    _adapterHover = false;
                    _urlHover = false;
                    _urlWellPanel.Invalidate();
                }
            };
            _urlWellPanel.MouseClick += delegate(object s, MouseEventArgs e)
            {
                if (e.Button != MouseButtons.Left || e.X >= _urlActionsBar.Left - 6) return;
                if (e.Y < 26) ShowAdapterPickerMenu(_urlWellPanel);
                else CopyPrimaryUrl();
            };
            Controls.Add(_urlWellPanel);

            _urlActionsBar = new ObsidianSegmentedBar();
            _urlActionsBar.Location = new Point(_urlWellPanel.Width - 13 - _urlActionsBar.Width, 13);
            _urlActionsBar.CopyClicked += delegate { CopyPrimaryUrl(); };
            _urlActionsBar.QrClicked += delegate { ShowQrDialog(); };
            _urlActionsBar.OpenClicked += delegate { OpenBrowser(); };
            _urlWellPanel.Controls.Add(_urlActionsBar);

            // ── 4-Column Hairline Metrics Strip ──────────────────────────────
            _metricsStrip = new ObsidianSurfacePanel();
            _metricsStrip.Location = new Point(1, 189);
            _metricsStrip.Size = new Size(WinWidth - 2, 56);
            _metricsStrip.BackColor = ObsidianColors.MetricsBg;
            _metricsStrip.Paint += delegate(object s, PaintEventArgs e)
            {
                Graphics g = e.Graphics;
                g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

                int w = _metricsStrip.Width;
                int h = _metricsStrip.Height;
                using (Pen div = new Pen(ObsidianColors.Divider, 1f))
                {
                    g.DrawLine(div, 0, 0, w, 0);
                    g.DrawLine(div, 0, h - 1, w, h - 1);
                    for (int i = 1; i < 4; i++)
                    {
                        int x = (w * i) / 4;
                        g.DrawLine(div, x, 0, x, h - 1);
                    }
                }

                string[] labels = new string[] { "grandMA2", "Art-Net", "Clients", "Show" };
                string[] values = new string[] { _metricMa2, _metricDmx, _metricClients, _metricShow };
                Color[] colors = new Color[] { _metricMa2Color, _metricDmxColor, _metricClientsColor, _metricShowColor };

                using (Font lblFont = new Font("Segoe UI", 7.5F, FontStyle.Regular))
                using (Font valFont = new Font("Consolas", 8.5F, FontStyle.Bold))
                {
                    for (int i = 0; i < 4; i++)
                    {
                        int colX = (w * i) / 4;
                        int colW = ((w * (i + 1)) / 4) - colX;
                        TextRenderer.DrawText(
                            g,
                            labels[i],
                            lblFont,
                            new Rectangle(colX + 4, 11, colW - 8, 16),
                            ObsidianColors.TextDim,
                            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix
                        );
                        TextRenderer.DrawText(
                            g,
                            values[i],
                            valFont,
                            new Rectangle(colX + 4, 28, colW - 8, 18),
                            colors[i],
                            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix
                        );
                    }
                }
            };
            Controls.Add(_metricsStrip);

            // ── Quiet Footer Text-Link Bar ───────────────────────────────────
            Panel footerBar = new Panel();
            footerBar.Location = new Point(1, 245);
            footerBar.Size = new Size(WinWidth - 2, 40);
            footerBar.BackColor = ObsidianColors.Bg;
            Controls.Add(footerBar);

            _resyncLink = new ObsidianTextLink();
            _resyncLink.Text = "Re-sync";
            _resyncLink.PrimaryTone = true;
            _resyncLink.Location = new Point(22, 8);
            _resyncLink.Height = 24;
            _resyncLink.Enabled = false;
            _resyncLink.Click += delegate { TriggerForceSync(); };
            footerBar.Controls.Add(_resyncLink);

            _restartLink = new ObsidianTextLink();
            _restartLink.Text = "Restart";
            _restartLink.Location = new Point(_resyncLink.Right + 16, 8);
            _restartLink.Height = 24;
            _restartLink.Click += delegate { RestartServer(); };
            footerBar.Controls.Add(_restartLink);

            _logLink = new ObsidianTextLink();
            _logLink.Text = "Log";
            _logLink.Suffix = " (0)";
            _logLink.Location = new Point(_restartLink.Right + 16, 8);
            _logLink.Height = 24;
            _logLink.Click += delegate { ToggleLogDrawer(); };
            footerBar.Controls.Add(_logLink);

            _hideLink = new ObsidianTextLink();
            _hideLink.Text = "Hide";
            _hideLink.Height = 24;
            _hideLink.Location = new Point(footerBar.Width - 22 - _hideLink.Width, 8);
            _hideLink.Click += delegate { HideToTray(); };
            footerBar.Controls.Add(_hideLink);

            _settingsLink = new ObsidianTextLink();
            _settingsLink.Text = "Settings";
            _settingsLink.Height = 24;
            _settingsLink.Location = new Point(_hideLink.Left - 16 - _settingsLink.Width, 8);
            _settingsLink.Click += delegate { ShowSettingsDialog(); };
            footerBar.Controls.Add(_settingsLink);

            // ── Collapsible Inline Log Drawer ────────────────────────────────
            _logDrawer = new Panel();
            _logDrawer.Location = new Point(1, 285);
            _logDrawer.Size = new Size(WinWidth - 2, WinHeightExpanded - WinHeightCollapsed);
            _logDrawer.BackColor = ObsidianColors.LogBg;
            _logDrawer.Visible = false;
            _logDrawer.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen div = new Pen(ObsidianColors.Divider, 1f))
                {
                    e.Graphics.DrawLine(div, 0, 0, _logDrawer.Width, 0);
                }
            };
            Controls.Add(_logDrawer);

            Label logHdr = new Label();
            logHdr.Text = "LIVE LOG";
            logHdr.Font = new Font("Segoe UI", 7F, FontStyle.Bold);
            logHdr.ForeColor = ObsidianColors.TextFaint;
            logHdr.Location = new Point(22, 9);
            logHdr.AutoSize = true;
            logHdr.BackColor = Color.Transparent;
            _logDrawer.Controls.Add(logHdr);

            _clearLogLink = new ObsidianTextLink();
            _clearLogLink.Text = "Clear";
            _clearLogLink.Font = new Font("Segoe UI", 7.5F, FontStyle.Regular);
            _clearLogLink.Height = 20;
            _clearLogLink.Location = new Point(_logDrawer.Width - 22 - _clearLogLink.Width, 6);
            _clearLogLink.Click += delegate
            {
                _logLines.Clear();
                if (_logBox != null) _logBox.Clear();
                if (_logLink != null) _logLink.Suffix = " (0)";
            };
            _logDrawer.Controls.Add(_clearLogLink);

            _logBox = new TextBox();
            _logBox.Multiline = true;
            _logBox.ReadOnly = true;
            _logBox.ScrollBars = ScrollBars.Vertical;
            _logBox.BackColor = ObsidianColors.LogBg;
            _logBox.ForeColor = Color.FromArgb(212, 212, 216);
            _logBox.Font = new Font("Consolas", 7.75F, FontStyle.Regular);
            _logBox.BorderStyle = BorderStyle.None;
            _logBox.Location = new Point(22, 29);
            _logBox.Size = new Size(_logDrawer.Width - 40, _logDrawer.Height - 40);
            _logBox.HandleCreated += ApplyDarkScrollbar;
            _logDrawer.Controls.Add(_logBox);
        }

        private void ToggleLogDrawer()
        {
            _logExpanded = !_logExpanded;
            int targetH = _logExpanded ? WinHeightExpanded : WinHeightCollapsed;
            _logDrawer.Visible = _logExpanded;
            MinimumSize = new Size(WinWidth, targetH);
            MaximumSize = new Size(WinWidth, targetH);
            ClientSize = new Size(WinWidth, targetH);
            if (_logLink != null) _logLink.Active = _logExpanded;
            if (_logExpanded && _logBox != null)
            {
                _logBox.SelectionStart = _logBox.TextLength;
                _logBox.ScrollToCaret();
            }
            Invalidate();
        }

        private string GetEffectiveBindHost()
        {
            if (!_lanMode) return "127.0.0.1";
            if (_bindAdapterOnly && !string.IsNullOrEmpty(_selectedAdapterIp))
            {
                List<AdapterOption> adapters = GetActiveIpv4Adapters();
                foreach (AdapterOption opt in adapters)
                {
                    if (opt.Ip == _selectedAdapterIp) return opt.Ip;
                }
            }
            return "0.0.0.0";
        }

        private string GetControlBaseUrl()
        {
            string bindHost = GetEffectiveBindHost();
            if (bindHost == "0.0.0.0" || bindHost == "127.0.0.1")
            {
                return string.Format("http://127.0.0.1:{0}", _serverPort);
            }
            return string.Format("http://{0}:{1}", bindHost, _serverPort);
        }

        private void UpdateServerDetailText()
        {
            List<AdapterOption> adapters = GetActiveIpv4Adapters();
            string selectedName = "LAN";
            if (!_lanMode)
            {
                _adapterPrefix = "Localhost";
                _adapterModeTag = " · Local Only ▾";
                _adapterLockedHighlight = false;
            }
            else
            {
                string activeIp = "";
                if (!string.IsNullOrEmpty(_selectedAdapterIp))
                {
                    foreach (AdapterOption opt in adapters)
                    {
                        if (opt.Ip == _selectedAdapterIp)
                        {
                            activeIp = opt.Ip;
                            selectedName = opt.InterfaceName;
                            break;
                        }
                    }
                }
                if (string.IsNullOrEmpty(activeIp) && adapters.Count > 0)
                {
                    activeIp = adapters[0].Ip;
                    selectedName = adapters[0].InterfaceName;
                }
                _adapterPrefix = selectedName;
                if (_bindAdapterOnly && !string.IsNullOrEmpty(activeIp))
                {
                    _adapterModeTag = " · Locked ▾";
                    _adapterLockedHighlight = true;
                }
                else
                {
                    _adapterModeTag = " · All LAN ▾";
                    _adapterLockedHighlight = false;
                }
            }
            if (_urlWellPanel != null) _urlWellPanel.Invalidate();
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
                return string.Format("http://127.0.0.1:{0}", _serverPort);
            }

            List<AdapterOption> adapters = GetActiveIpv4Adapters();
            if (!string.IsNullOrEmpty(_selectedAdapterIp))
            {
                foreach (AdapterOption opt in adapters)
                {
                    if (opt.Ip == _selectedAdapterIp)
                    {
                        return string.Format("http://{0}:{1}", opt.Ip, _serverPort);
                    }
                }
            }
            if (adapters.Count > 0)
            {
                return string.Format("http://{0}:{1}", adapters[0].Ip, _serverPort);
            }
            return string.Format("http://127.0.0.1:{0}", _serverPort);
        }

        private void ShowAdapterPickerMenu(Control anchor)
        {
            List<AdapterOption> adapters = GetActiveIpv4Adapters();
            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Renderer = new HubDarkMenuRenderer();
            menu.ShowImageMargin = false;
            menu.Padding = new Padding(2, 4, 2, 4);
            menu.BackColor = HubColors.Surface;
            menu.ForeColor = HubColors.Text;
            menu.Font = new Font("Segoe UI", 8.5F, FontStyle.Regular);

            ToolStripMenuItem header = new ToolStripMenuItem("Network Bind & Adapter");
            header.Enabled = false;
            menu.Items.Add(header);
            menu.Items.Add(new ToolStripSeparator());

            if (!_lanMode || adapters.Count == 0)
            {
                ToolStripMenuItem none = new ToolStripMenuItem(
                    !_lanMode ? "Currently Local Only (127.0.0.1)" : "No active network adapters found"
                );
                none.Enabled = false;
                menu.Items.Add(none);
            }
            else
            {
                string currentUrl = _primaryLanUrl;
                foreach (AdapterOption opt in adapters)
                {
                    string ip = opt.Ip;
                    string url = string.Format("http://{0}:{1}", ip, _serverPort);
                    string tag = opt.IsLightingNet ? " [MA-Net / Art-Net]" : "";
                    string prefix = (url == currentUrl) ? "● " : "   ";
                    ToolStripMenuItem item = new ToolStripMenuItem(
                        prefix + ip + ":" + _serverPort + "  (" + opt.InterfaceName + ")" + tag
                    );
                    item.Click += delegate
                    {
                        _lanMode = true;
                        _selectedAdapterIp = ip;
                        SaveConfig();
                        RefreshPrimaryUrl();
                        UpdateServerDetailText();
                        AppendLog(
                            "[NETWORK] Primary URL set to " + _primaryLanUrl + " (" + opt.InterfaceName + ")." +
                            (_bindAdapterOnly ? " Click Restart to bind strictly to " + ip + "." : "")
                        );
                    };
                    menu.Items.Add(item);
                }
            }

            menu.Items.Add(new ToolStripSeparator());

            if (_lanMode && adapters.Count > 0)
            {
                ToolStripMenuItem lockOnly = new ToolStripMenuItem(
                    (_bindAdapterOnly ? "☑ " : "☐ ") + "Lock bind to selected adapter only"
                );
                lockOnly.Click += delegate
                {
                    _bindAdapterOnly = !_bindAdapterOnly;
                    if (_bindAdapterOnly && string.IsNullOrEmpty(_selectedAdapterIp))
                    {
                        _selectedAdapterIp = adapters[0].Ip;
                    }
                    SaveConfig();
                    UpdateServerDetailText();
                    AppendLog(
                        _bindAdapterOnly
                            ? ("[CONFIG] Locked bind to adapter " + _selectedAdapterIp + ". Click Restart to apply.")
                            : "[CONFIG] Bind restored to all adapters (0.0.0.0). Click Restart to apply."
                    );
                };
                menu.Items.Add(lockOnly);
            }

            ToolStripMenuItem lanToggleItem = new ToolStripMenuItem(
                _lanMode ? "   Switch to Local Only (127.0.0.1)" : "● Enable LAN Network Access"
            );
            lanToggleItem.Click += delegate
            {
                _lanMode = !_lanMode;
                SaveConfig();
                RefreshPrimaryUrl();
                UpdateServerDetailText();
                AppendLog("[CONFIG] Bind mode set to " + (_lanMode ? ("Network (" + GetEffectiveBindHost() + ")") : "Local (127.0.0.1)") + ". Click Restart to apply.");
            };
            menu.Items.Add(lanToggleItem);

            menu.Closed += delegate
            {
                BeginInvoke((MethodInvoker)delegate { menu.Dispose(); });
            };
            menu.Show(anchor, new Point(0, 26));
        }

        private void RefreshPrimaryUrl()
        {
            _primaryLanUrl = DetectPrimaryLanUrl();
            UpdateServerDetailText();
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
                    string bindHost = GetEffectiveBindHost();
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
                    psi.EnvironmentVariables["PORT"] = _serverPort.ToString();
                    psi.EnvironmentVariables["VMA2_DIST_DIR"] = _distDir;
                    psi.EnvironmentVariables["VMA2_WATCH_STDIN"] = "1";
                    psi.EnvironmentVariables["VMA2_AUTO_CONNECT"] = "1";
                    psi.EnvironmentVariables["VMA2_MA2_HOST"] = _ma2Host;
                    psi.EnvironmentVariables["VMA2_MA2_PORT"] = _ma2Port.ToString();
                    psi.EnvironmentVariables["VMA2_MA2_USER"] = _ma2User;
                    psi.EnvironmentVariables["VMA2_MA2_PASS"] = _ma2Pass;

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
                    AppendLog(string.Format("[SERVER] Starting on {0}:{1} (MA2 target {2}:{3})...", bindHost, _serverPort, _ma2Host, _ma2Port));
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
            _showSyncing = false;
            _showfileName = "";
            _showFixtureCount = 0;
            _showPatchFixtureCount = 0;
            _showGroupCount = 0;
            _showPresetCount = 0;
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
            string controlBase = GetControlBaseUrl();
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(controlBase + "/api/telnet");
                    req.Method = "GET";
                    req.Timeout = 1500;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        string json = sr.ReadToEnd();
                        string state = ExtractJsonString(json, "state") ?? "disconnected";
                        string host = ExtractJsonString(json, "host") ?? _ma2Host;
                        int port = ExtractJsonInt(json, "port");
                        string version = ExtractJsonString(json, "ma2Version") ?? "";
                        string lastError = ExtractJsonString(json, "lastError") ?? "";
                        string prompt = ExtractJsonString(json, "prompt") ?? "";

                        _telnetState = state;
                        _telnetConnected = string.Equals(state, "connected", StringComparison.OrdinalIgnoreCase);
                        _telnetHost = string.IsNullOrEmpty(host) ? _ma2Host : host;
                        _telnetPort = port > 0 ? port : _ma2Port;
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
                                string hostText = string.IsNullOrEmpty(host) ? _ma2Host : host;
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
                    HttpWebRequest dmxReq = (HttpWebRequest)WebRequest.Create(controlBase + "/api/dmx/status");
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
                try
                {
                    HttpWebRequest sfReq = (HttpWebRequest)WebRequest.Create(controlBase + "/api/showfile?meta=1");
                    sfReq.Method = "GET";
                    sfReq.Timeout = 1000;
                    using (HttpWebResponse sfResp = (HttpWebResponse)sfReq.GetResponse())
                    using (StreamReader sfSr = new StreamReader(sfResp.GetResponseStream(), Encoding.UTF8))
                    {
                        string sfJson = sfSr.ReadToEnd();
                        _showSyncing = ExtractJsonBool(sfJson, "syncing");
                        _showfileName = ExtractJsonString(sfJson, "showfileName") ?? "";
                        _showFixtureCount = ExtractJsonInt(sfJson, "fixtureCount");
                        _showPatchFixtureCount = ExtractJsonInt(sfJson, "patchFixtureCount");
                        _showGroupCount = ExtractJsonInt(sfJson, "groupCount");
                        _showPresetCount = ExtractJsonInt(sfJson, "presetCount");
                    }
                }
                catch
                {
                    // leave last known showfile metadata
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
                _heroDotColor = ObsidianColors.Amber;
                _heroTitle = "Preparing…";
                _heroSub = "Extracting portable runtime…";
                _heroCtaBtn.Text = "Setup…";
                _heroCtaBtn.IsPrimary = false;
                _heroCtaBtn.Enabled = false;
                _heroCtaBtn.Size = new Size(92, 34);
                _heroCtaBtn.Location = new Point(_heroPanel.Width - 24 - 92, 20);

                _metricMa2 = "Wait";
                _metricMa2Color = ObsidianColors.Amber;
                _metricDmx = "Wait";
                _metricDmxColor = ObsidianColors.Amber;
                _metricClients = "—";
                _metricClientsColor = ObsidianColors.TextDim;
                _metricShow = "—";
                _metricShowColor = ObsidianColors.TextDim;

                if (_urlActionsBar != null) _urlActionsBar.ActionsEnabled = false;
                if (_resyncLink != null) _resyncLink.Enabled = false;
                if (_restartLink != null) _restartLink.Enabled = false;
                if (_menuToggleServer != null) _menuToggleServer.Text = "Preparing...";
                SetTrayStatus(_iconAmber, "MA2 Focus Server — Preparing...");
            }
            else if (!_serverRunning)
            {
                _heroDotColor = ObsidianColors.TextDim;
                _heroTitle = "Stopped";
                _heroSub = "Server is offline — click Start to resume";
                _heroCtaBtn.Text = "Start Server";
                _heroCtaBtn.IsPrimary = true;
                _heroCtaBtn.Enabled = true;
                _heroCtaBtn.Size = new Size(112, 34);
                _heroCtaBtn.Location = new Point(_heroPanel.Width - 24 - 112, 20);

                _metricMa2 = "Offline";
                _metricMa2Color = ObsidianColors.TextDim;
                _metricDmx = "Offline";
                _metricDmxColor = ObsidianColors.TextDim;
                _metricClients = "—";
                _metricClientsColor = ObsidianColors.TextDim;
                _metricShow = "—";
                _metricShowColor = ObsidianColors.TextDim;

                if (_urlActionsBar != null) _urlActionsBar.ActionsEnabled = false;
                if (_resyncLink != null) _resyncLink.Enabled = false;
                if (_restartLink != null) _restartLink.Enabled = true;
                if (_menuToggleServer != null) _menuToggleServer.Text = "Start Server";
                SetTrayStatus(_iconRed, "MA2 Focus Server — Stopped");
            }
            else
            {
                _heroCtaBtn.Text = "Stop";
                _heroCtaBtn.IsPrimary = false;
                _heroCtaBtn.Enabled = true;
                _heroCtaBtn.Size = new Size(76, 34);
                _heroCtaBtn.Location = new Point(_heroPanel.Width - 24 - 76, 20);

                if (_urlActionsBar != null) _urlActionsBar.ActionsEnabled = true;
                if (_restartLink != null) _restartLink.Enabled = true;
                if (_menuToggleServer != null) _menuToggleServer.Text = "Stop Server";

                // Clients metric
                if (_clientCount > 0)
                {
                    _metricClients = string.Format("{0} active", _clientCount);
                    _metricClientsColor = ObsidianColors.TextBright;
                }
                else
                {
                    _metricClients = "0 idle";
                    _metricClientsColor = ObsidianColors.TextSecondary;
                }

                // Art-Net metric
                if (_artnetActive)
                {
                    _metricDmx = string.Format("{0} uni live", _artnetUniverses);
                    _metricDmxColor = ObsidianColors.Emerald;
                }
                else if (_artnetPollCount > 0 && _artnetDmxCount == 0)
                {
                    _metricDmx = "Poll only";
                    _metricDmxColor = ObsidianColors.Amber;
                }
                else
                {
                    _metricDmx = "Standby";
                    _metricDmxColor = ObsidianColors.AmberSoft;
                }

                // grandMA2 + Showfile summary + Hero status
                string hostPort = string.Format("{0}:{1}", _telnetHost, _telnetPort);
                if (_resyncLink != null) _resyncLink.Enabled = _telnetConnected && !_showSyncing;

                string showSummary = "";
                if (!string.IsNullOrEmpty(_showfileName) || _showFixtureCount > 0)
                {
                    string fixPart = _showPatchFixtureCount > 0
                        ? string.Format("{0}+{1}F", _showFixtureCount, _showPatchFixtureCount)
                        : string.Format("{0}F", _showFixtureCount);
                    string showLabel = string.IsNullOrEmpty(_showfileName) ? "Show synced" : _showfileName;
                    showSummary = string.Format("{0} · {1} · {2}G · {3}P", showLabel, fixPart, _showGroupCount, _showPresetCount);
                }

                if (_telnetConnected)
                {
                    _metricMa2 = string.IsNullOrEmpty(_telnetVersion) ? "Connected" : ("v" + _telnetVersion);
                    _metricMa2Color = ObsidianColors.Emerald;

                    if (_showSyncing)
                    {
                        _heroDotColor = ObsidianColors.Amber;
                        _heroTitle = "Syncing…";
                        _heroSub = "Reading showfile from " + hostPort;
                        _metricShow = "Syncing";
                        _metricShowColor = ObsidianColors.Amber;
                    }
                    else if (_artnetActive)
                    {
                        _heroDotColor = ObsidianColors.Emerald;
                        _heroTitle = "Ready";
                        _heroSub = string.IsNullOrEmpty(showSummary) ? ("Connected · " + hostPort) : showSummary;
                        _metricShow = string.IsNullOrEmpty(showSummary) ? "Waiting" : "Synced";
                        _metricShowColor = string.IsNullOrEmpty(showSummary) ? ObsidianColors.TextSecondary : ObsidianColors.Text;
                    }
                    else
                    {
                        _heroDotColor = ObsidianColors.Amber;
                        _heroTitle = "Ready · No DMX";
                        _heroSub = string.IsNullOrEmpty(showSummary) ? ("MA2 OK · Waiting for Art-Net") : showSummary;
                        _metricShow = string.IsNullOrEmpty(showSummary) ? "Waiting" : "Synced";
                        _metricShowColor = string.IsNullOrEmpty(showSummary) ? ObsidianColors.TextSecondary : ObsidianColors.Text;
                    }
                    SetTrayStatus(_iconGreen, string.Format("MA2 Focus — MA2 OK · {0} {1}", _clientCount, _clientCount == 1 ? "client" : "clients"));
                }
                else if (_telnetState == "reconnecting" || _telnetState == "connecting")
                {
                    _heroDotColor = ObsidianColors.Amber;
                    _heroTitle = "Connecting…";
                    _heroSub = "Waiting for grandMA2 at " + hostPort;
                    _metricMa2 = "Connecting";
                    _metricMa2Color = ObsidianColors.Amber;
                    _metricShow = "—";
                    _metricShowColor = ObsidianColors.TextDim;
                    SetTrayStatus(_iconAmber, "MA2 Focus — Server ON · MA2 connecting");
                }
                else
                {
                    _heroDotColor = ObsidianColors.Amber;
                    _heroTitle = "Retrying…";
                    _heroSub = !string.IsNullOrEmpty(_telnetLastError)
                        ? _telnetLastError
                        : ("Retrying grandMA2 at " + hostPort + "…");
                    _metricMa2 = "Retrying";
                    _metricMa2Color = ObsidianColors.Amber;
                    _metricShow = "—";
                    _metricShowColor = ObsidianColors.TextDim;
                    SetTrayStatus(_iconAmber, "MA2 Focus — Server ON · MA2 retrying");
                }
            }

            if (_heroPanel != null) _heroPanel.Invalidate();
            if (_urlWellPanel != null) _urlWellPanel.Invalidate();
            if (_metricsStrip != null) _metricsStrip.Invalidate();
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
                if (_logLink != null)
                {
                    _logLink.Suffix = " (" + _logLines.Count + ")";
                }
                if (_logBox != null)
                {
                    _logBox.Text = string.Join(Environment.NewLine, _logLines.ToArray());
                    if (_logExpanded)
                    {
                        _logBox.SelectionStart = _logBox.TextLength;
                        _logBox.ScrollToCaret();
                    }
                }
            });
        }

        private void OpenBrowser()
        {
            try
            {
                Process.Start(GetControlBaseUrl());
            }
            catch (Exception ex)
            {
                AppendLog("[ERROR] Failed to open browser: " + ex.Message);
            }
        }

        private void TriggerForceSync()
        {
            if (!_serverRunning || !_telnetConnected || _showSyncing)
            {
                AppendLog("[INFO] Connect to grandMA2 first before re-syncing.");
                return;
            }
            _showSyncing = true;
            UpdateStatusUi();
            string url = GetControlBaseUrl() + "/api/telnet";
            AppendLog("[SYNC] Manual re-sync triggered from server window...");
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                    req.Method = "POST";
                    req.ContentType = "application/json";
                    req.Timeout = 45000;
                    byte[] body = Encoding.UTF8.GetBytes("{\"action\":\"sync\"}");
                    req.ContentLength = body.Length;
                    using (Stream st = req.GetRequestStream())
                    {
                        st.Write(body, 0, body.Length);
                    }
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        sr.ReadToEnd();
                    }
                    AppendLog("[SYNC] Re-sync complete.");
                }
                catch (Exception ex)
                {
                    AppendLog("[ERROR] Re-sync failed: " + ex.Message);
                }
                finally
                {
                    _showSyncing = false;
                    PollTelnetStatusAsync();
                }
            });
        }

        private static string EscapeJson(string s)
        {
            if (s == null) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "");
        }

        private void LoadConfig()
        {
            try
            {
                if (!File.Exists(_configPath)) return;
                string json = File.ReadAllText(_configPath, Encoding.UTF8);
                int sp = ExtractJsonInt(json, "serverPort");
                if (sp >= 1 && sp <= 65535) _serverPort = sp;
                if (json.Contains("\"lanMode\"")) _lanMode = ExtractJsonBool(json, "lanMode");
                if (json.Contains("\"bindAdapterOnly\"")) _bindAdapterOnly = ExtractJsonBool(json, "bindAdapterOnly");
                string sel = ExtractJsonString(json, "selectedAdapterIp");
                if (!string.IsNullOrEmpty(sel)) _selectedAdapterIp = sel;
                string mh = ExtractJsonString(json, "ma2Host");
                if (!string.IsNullOrEmpty(mh)) _ma2Host = mh;
                int mp = ExtractJsonInt(json, "ma2Port");
                if (mp >= 1 && mp <= 65535) _ma2Port = mp;
                string mu = ExtractJsonString(json, "ma2User");
                if (!string.IsNullOrEmpty(mu)) _ma2User = mu;
                string mw = ExtractJsonString(json, "ma2Pass");
                if (mw != null) _ma2Pass = mw;
            }
            catch
            {
                // fall back safely to defaults on unreadable config
            }
        }

        private void SaveConfig()
        {
            try
            {
                string dir = Path.GetDirectoryName(_configPath);
                if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir))
                {
                    Directory.CreateDirectory(dir);
                }
                string json = "{\r\n" +
                    "  \"serverPort\": " + _serverPort + ",\r\n" +
                    "  \"lanMode\": " + (_lanMode ? "true" : "false") + ",\r\n" +
                    "  \"bindAdapterOnly\": " + (_bindAdapterOnly ? "true" : "false") + ",\r\n" +
                    "  \"selectedAdapterIp\": \"" + EscapeJson(_selectedAdapterIp ?? "") + "\",\r\n" +
                    "  \"ma2Host\": \"" + EscapeJson(_ma2Host) + "\",\r\n" +
                    "  \"ma2Port\": " + _ma2Port + ",\r\n" +
                    "  \"ma2User\": \"" + EscapeJson(_ma2User) + "\",\r\n" +
                    "  \"ma2Pass\": \"" + EscapeJson(_ma2Pass) + "\"\r\n" +
                    "}\r\n";
                File.WriteAllText(_configPath, json, Encoding.UTF8);
            }
            catch (Exception ex)
            {
                AppendLog("[WARN] Failed to save config.json: " + ex.Message);
            }
        }

        private void ApplyHubDialogChrome(Form dlg, string title, int width, int height)
        {
            dlg.Text = title;
            dlg.FormBorderStyle = FormBorderStyle.None;
            dlg.MaximizeBox = false;
            dlg.MinimizeBox = false;
            dlg.ShowInTaskbar = false;
            dlg.StartPosition = FormStartPosition.CenterParent;
            dlg.BackColor = HubColors.Bg;
            dlg.ForeColor = HubColors.Text;
            dlg.Font = new Font("Segoe UI", 9F, FontStyle.Regular);
            dlg.ClientSize = new Size(width, height);
            dlg.Icon = _baseIcon != null ? _baseIcon : _iconAmber;

            dlg.HandleCreated += delegate
            {
                try
                {
                    int pref = DWMWCP_ROUND;
                    DwmSetWindowAttribute(dlg.Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
                }
                catch
                {
                    // ignore on older Windows
                }
            };

            dlg.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen borderPen = new Pen(HubColors.Border, 1))
                {
                    e.Graphics.DrawRectangle(borderPen, 0, 0, dlg.ClientSize.Width - 1, dlg.ClientSize.Height - 1);
                }
            };

            Panel titleBar = new Panel();
            titleBar.Location = new Point(1, 1);
            titleBar.Size = new Size(width - 2, 34);
            titleBar.BackColor = HubColors.TitleBar;
            titleBar.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen line = new Pen(HubColors.Divider, 1))
                {
                    e.Graphics.DrawLine(line, 0, titleBar.Height - 1, titleBar.Width, titleBar.Height - 1);
                }
            };
            MouseEventHandler drag = delegate(object s, MouseEventArgs e)
            {
                if (e.Button == MouseButtons.Left)
                {
                    ReleaseCapture();
                    SendMessage(dlg.Handle, WM_NCLBUTTONDOWN, HTCAPTION, 0);
                }
            };
            titleBar.MouseDown += drag;
            dlg.Controls.Add(titleBar);

            PictureBox miniIcon = new PictureBox();
            miniIcon.Location = new Point(12, 8);
            miniIcon.Size = new Size(18, 18);
            miniIcon.SizeMode = PictureBoxSizeMode.Zoom;
            miniIcon.BackColor = Color.Transparent;
            if (_brandBitmap != null) miniIcon.Image = _brandBitmap;
            miniIcon.MouseDown += drag;
            titleBar.Controls.Add(miniIcon);

            Label winTitle = new Label();
            winTitle.Text = title;
            winTitle.Font = new Font("Segoe UI", 8.5F, FontStyle.Regular);
            winTitle.ForeColor = HubColors.TextMuted;
            winTitle.Location = new Point(36, 9);
            winTitle.AutoSize = true;
            winTitle.BackColor = Color.Transparent;
            winTitle.MouseDown += drag;
            titleBar.Controls.Add(winTitle);

            HubTitleButton btnClose = new HubTitleButton();
            btnClose.Location = new Point(width - 42, 0);
            btnClose.Size = new Size(40, 33);
            btnClose.IsCloseButton = true;
            btnClose.Click += delegate { dlg.Close(); };
            titleBar.Controls.Add(btnClose);
        }

        private void ShowSettingsDialog()
        {
            using (Form dlg = new Form())
            {
                ApplyHubDialogChrome(dlg, "MA2 Focus Server Settings", 420, 412);

                Func<Control, string, int, int, int, string, bool, HubTextBox> addField =
                    delegate(Control parent, string label, int x, int y, int width, string val, bool secret)
                {
                    Label lbl = new Label();
                    lbl.Text = label;
                    lbl.Font = new Font("Segoe UI", 7.5F, FontStyle.Bold);
                    lbl.ForeColor = HubColors.TextMuted;
                    lbl.Location = new Point(x, y);
                    lbl.AutoSize = true;
                    parent.Controls.Add(lbl);

                    HubTextBox tb = new HubTextBox();
                    tb.Text = val;
                    tb.UsePassword = secret;
                    tb.Location = new Point(x, y + 18);
                    tb.Size = new Size(width, 34);
                    parent.Controls.Add(tb);
                    return tb;
                };

                // Section 1: WEB SERVER
                HubSectionHeader webHdr = new HubSectionHeader();
                webHdr.Text = "WEB SERVER";
                webHdr.Location = new Point(20, 50);
                webHdr.Size = new Size(380, 18);
                dlg.Controls.Add(webHdr);

                RoundedCardPanel webCard = new RoundedCardPanel();
                webCard.Location = new Point(20, 72);
                webCard.Size = new Size(380, 82);
                dlg.Controls.Add(webCard);

                HubTextBox tbPort = addField(webCard, "HTTP PORT", 14, 14, 108, _serverPort.ToString(), false);

                Label lockLbl = new Label();
                lockLbl.Text = string.IsNullOrEmpty(_selectedAdapterIp)
                    ? "ADAPTER BIND"
                    : ("LOCK TO " + _selectedAdapterIp);
                lockLbl.Font = new Font("Segoe UI", 7.5F, FontStyle.Bold);
                lockLbl.ForeColor = HubColors.TextMuted;
                lockLbl.Location = new Point(140, 14);
                lockLbl.AutoSize = true;
                webCard.Controls.Add(lockLbl);

                HubToggleSwitch lockSwitch = new HubToggleSwitch();
                lockSwitch.Text = "Selected Only";
                lockSwitch.Checked = _bindAdapterOnly;
                lockSwitch.Location = new Point(140, 36);
                lockSwitch.Size = new Size(138, 28);
                webCard.Controls.Add(lockSwitch);

                // Section 2: GRANDMA2 TELNET
                HubSectionHeader ma2Hdr = new HubSectionHeader();
                ma2Hdr.Text = "GRANDMA2 TELNET";
                ma2Hdr.Location = new Point(20, 168);
                ma2Hdr.Size = new Size(380, 18);
                dlg.Controls.Add(ma2Hdr);

                RoundedCardPanel ma2Card = new RoundedCardPanel();
                ma2Card.Location = new Point(20, 190);
                ma2Card.Size = new Size(380, 144);
                dlg.Controls.Add(ma2Card);

                HubTextBox tbMa2Host = addField(ma2Card, "HOST / IP", 14, 14, 240, _ma2Host, false);
                HubTextBox tbMa2Port = addField(ma2Card, "PORT", 266, 14, 100, _ma2Port.ToString(), false);
                HubTextBox tbMa2User = addField(ma2Card, "USERNAME", 14, 78, 170, _ma2User, false);
                HubTextBox tbMa2Pass = addField(ma2Card, "PASSWORD", 196, 78, 170, _ma2Pass, true);

                Label errLbl = new Label();
                errLbl.Text = "Saved to %LocalAppData%\\VirtualGrandMA2\\config.json";
                errLbl.Font = new Font("Segoe UI", 7.5F, FontStyle.Regular);
                errLbl.ForeColor = HubColors.TextDim;
                errLbl.Location = new Point(20, 344);
                errLbl.Size = new Size(380, 18);
                errLbl.AutoEllipsis = true;
                dlg.Controls.Add(errLbl);

                HubButton btnCancel = new HubButton();
                btnCancel.Text = "Cancel";
                btnCancel.ButtonStyle = HubButtonStyle.GhostOutline;
                btnCancel.Location = new Point(182, 368);
                btnCancel.Size = new Size(92, 32);
                btnCancel.Click += delegate { dlg.Close(); };
                dlg.Controls.Add(btnCancel);

                HubButton btnSave = new HubButton();
                btnSave.Text = "Save & Restart";
                btnSave.ButtonStyle = HubButtonStyle.PrimaryYellow;
                btnSave.Location = new Point(282, 368);
                btnSave.Size = new Size(118, 32);
                btnSave.Click += delegate
                {
                    int newPort;
                    int newMa2Port;
                    string newHost = tbMa2Host.Text.Trim();
                    string newUser = tbMa2User.Text.Trim();
                    if (!int.TryParse(tbPort.Text.Trim(), out newPort) || newPort < 1 || newPort > 65535)
                    {
                        errLbl.Text = "Web Server Port must be between 1 and 65535.";
                        errLbl.ForeColor = HubColors.Danger;
                        return;
                    }
                    if (!int.TryParse(tbMa2Port.Text.Trim(), out newMa2Port) || newMa2Port < 1 || newMa2Port > 65535)
                    {
                        errLbl.Text = "grandMA2 Telnet Port must be between 1 and 65535.";
                        errLbl.ForeColor = HubColors.Danger;
                        return;
                    }
                    if (string.IsNullOrEmpty(newHost)) newHost = "127.0.0.1";
                    if (string.IsNullOrEmpty(newUser)) newUser = "administrator";

                    _serverPort = newPort;
                    _ma2Host = newHost;
                    _ma2Port = newMa2Port;
                    _ma2User = newUser;
                    _ma2Pass = tbMa2Pass.Text;
                    _bindAdapterOnly = lockSwitch.Checked;
                    if (_bindAdapterOnly && string.IsNullOrEmpty(_selectedAdapterIp))
                    {
                        List<AdapterOption> adapters = GetActiveIpv4Adapters();
                        if (adapters.Count > 0) _selectedAdapterIp = adapters[0].Ip;
                    }
                    SaveConfig();
                    RefreshPrimaryUrl();
                    UpdateServerDetailText();
                    AppendLog(string.Format("[CONFIG] Saved: port={0}, MA2={1}:{2}, bindOnly={3}", _serverPort, _ma2Host, _ma2Port, _bindAdapterOnly));
                    dlg.Close();
                    RestartServer();
                };
                dlg.Controls.Add(btnSave);
                dlg.KeyPreview = true;
                dlg.KeyDown += delegate(object s, KeyEventArgs e)
                {
                    if (e.KeyCode == Keys.Escape) dlg.Close();
                };
                dlg.ShowDialog(this);
            }
        }

        private void ShowQrDialog()
        {
            RefreshPrimaryUrl();
            Bitmap qrBmp = null;
            try
            {
                qrBmp = QrEncoder.RenderBitmap(_primaryLanUrl, 7, 4);
            }
            catch (Exception ex)
            {
                AppendLog("[ERROR] QR generation failed: " + ex.Message);
                return;
            }

            using (qrBmp)
            using (Form dlg = new Form())
            {
                int boxSize = Math.Max(220, Math.Min(280, qrBmp.Width));
                int w = boxSize + 56;
                int h = 34 + boxSize + 106;
                ApplyHubDialogChrome(dlg, "Scan to Connect", w, h);

                RoundedCardPanel qrCard = new RoundedCardPanel();
                qrCard.CornerRadius = 5;
                qrCard.FillColor = Color.White;
                qrCard.BorderColor = HubColors.Border;
                qrCard.Location = new Point(28, 52);
                qrCard.Size = new Size(boxSize, boxSize);
                dlg.Controls.Add(qrCard);

                PictureBox pb = new PictureBox();
                pb.Image = qrBmp;
                pb.SizeMode = PictureBoxSizeMode.Zoom;
                pb.BackColor = Color.White;
                pb.Location = new Point(6, 6);
                pb.Size = new Size(boxSize - 12, boxSize - 12);
                pb.Cursor = Cursors.Hand;
                pb.Click += delegate { dlg.Close(); };
                qrCard.Controls.Add(pb);

                Label urlLbl = new Label();
                urlLbl.Text = _primaryLanUrl;
                urlLbl.Font = new Font("Consolas", 10.5F, FontStyle.Bold);
                urlLbl.ForeColor = HubColors.AccentSoftText;
                urlLbl.TextAlign = ContentAlignment.MiddleCenter;
                urlLbl.Location = new Point(12, 52 + boxSize + 14);
                urlLbl.Size = new Size(w - 24, 22);
                urlLbl.Cursor = Cursors.Hand;
                urlLbl.Click += delegate { CopyPrimaryUrl(); };
                dlg.Controls.Add(urlLbl);

                Label hintLbl = new Label();
                hintLbl.Text = "Scan with phone / iPad camera on the same Wi-Fi";
                hintLbl.Font = new Font("Segoe UI", 8F, FontStyle.Regular);
                hintLbl.ForeColor = HubColors.TextMuted;
                hintLbl.TextAlign = ContentAlignment.MiddleCenter;
                hintLbl.Location = new Point(12, 52 + boxSize + 38);
                hintLbl.Size = new Size(w - 24, 20);
                dlg.Controls.Add(hintLbl);

                dlg.KeyPreview = true;
                dlg.KeyDown += delegate(object s, KeyEventArgs e)
                {
                    if (e.KeyCode == Keys.Escape || e.KeyCode == Keys.Enter) dlg.Close();
                };
                dlg.ShowDialog(this);
            }
        }

        private void CopyPrimaryUrl()
        {
            try
            {
                RefreshPrimaryUrl();
                Clipboard.SetText(_primaryLanUrl);
                if (_urlActionsBar != null) _urlActionsBar.CopyFlash = true;
                if (_copyFlashTimer != null)
                {
                    _copyFlashTimer.Stop();
                    _copyFlashTimer.Start();
                }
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
                if (_copyFlashTimer != null) _copyFlashTimer.Dispose();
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

    // Minimal self-contained ISO/IEC 18004 QR Code encoder (Byte mode, EC Level L, Versions 1-4).
    // Supports URLs up to 78 UTF-8 bytes with zero external dependencies.
    internal static class QrEncoder
    {
        private static readonly int[] DataCap = { 0, 17, 32, 53, 78 };
        private static readonly int[] DataCw = { 0, 19, 34, 55, 80 };
        private static readonly int[] EcCw = { 0, 7, 10, 15, 20 };
        private static readonly int[] AlignPos = { 0, 0, 18, 22, 26 };
        // ISO/IEC 18004 Table C.1 format info bits for EC Level L (01) and masks 0..7
        private static readonly int[] FormatL = { 0x77C4, 0x72F3, 0x7DAA, 0x789D, 0x662F, 0x6318, 0x6C41, 0x6976 };

        public static Bitmap RenderBitmap(string text, int scale, int quietZone)
        {
            bool[,] modules = Encode(text);
            int n = modules.GetLength(0);
            int imgSize = (n + quietZone * 2) * scale;
            Bitmap bmp = new Bitmap(imgSize, imgSize, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.Clear(Color.White);
                using (SolidBrush dark = new SolidBrush(Color.FromArgb(14, 14, 16)))
                {
                    for (int r = 0; r < n; r++)
                    {
                        for (int c = 0; c < n; c++)
                        {
                            if (modules[r, c])
                            {
                                g.FillRectangle(dark, (c + quietZone) * scale, (r + quietZone) * scale, scale, scale);
                            }
                        }
                    }
                }
            }
            return bmp;
        }

        private static bool[,] Encode(string text)
        {
            byte[] data = Encoding.UTF8.GetBytes(text ?? "");
            int version = 0;
            for (int v = 1; v <= 4; v++)
            {
                if (data.Length <= DataCap[v]) { version = v; break; }
            }
            if (version == 0) throw new InvalidOperationException("URL too long for compact QR encoder.");

            int dataLen = DataCw[version];
            int ecLen = EcCw[version];
            byte[] cw = BuildCodewords(data, dataLen, ecLen);
            int size = 17 + version * 4;

            bool[,] isFunc = new bool[size, size];
            bool[,] baseMod = new bool[size, size];
            DrawFunctionPatterns(baseMod, isFunc, version, size);
            PlaceDataBits(baseMod, isFunc, cw, size);

            int bestScore = int.MaxValue;
            bool[,] bestMat = null;
            for (int mask = 0; mask < 8; mask++)
            {
                bool[,] m = (bool[,])baseMod.Clone();
                ApplyMask(m, isFunc, mask, size);
                DrawFormatInfo(m, FormatL[mask], size);
                int score = ComputePenalty(m, size);
                if (score < bestScore)
                {
                    bestScore = score;
                    bestMat = m;
                }
            }
            return bestMat ?? baseMod;
        }

        private static byte[] BuildCodewords(byte[] input, int dataCw, int ecCw)
        {
            List<int> bits = new List<int>(dataCw * 8);
            AppendBits(bits, 0x4, 4); // Byte mode
            AppendBits(bits, input.Length, 8);
            for (int i = 0; i < input.Length; i++) AppendBits(bits, input[i], 8);
            int term = Math.Min(4, dataCw * 8 - bits.Count);
            AppendBits(bits, 0, term);
            while (bits.Count % 8 != 0) bits.Add(0);

            byte[] data = new byte[dataCw];
            for (int i = 0; i < bits.Count / 8; i++)
            {
                int b = 0;
                for (int j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
                data[i] = (byte)b;
            }
            int idx = bits.Count / 8;
            bool alt = false;
            while (idx < dataCw)
            {
                data[idx++] = (byte)(alt ? 0x11 : 0xEC);
                alt = !alt;
            }

            byte[] ec = ComputeReedSolomon(data, ecCw);
            byte[] all = new byte[dataCw + ecCw];
            Buffer.BlockCopy(data, 0, all, 0, dataCw);
            Buffer.BlockCopy(ec, 0, all, dataCw, ecCw);
            return all;
        }

        private static void AppendBits(List<int> bits, int val, int count)
        {
            for (int i = count - 1; i >= 0; i--) bits.Add((val >> i) & 1);
        }

        private static byte[] ComputeReedSolomon(byte[] data, int ecLen)
        {
            byte[] gen = new byte[ecLen];
            gen[ecLen - 1] = 1;
            int root = 1;
            for (int i = 0; i < ecLen; i++)
            {
                for (int j = 0; j < ecLen; j++)
                {
                    gen[j] = GfMul(gen[j], root);
                    if (j + 1 < ecLen) gen[j] ^= gen[j + 1];
                }
                root = GfMul(root, 0x02);
            }
            byte[] rem = new byte[ecLen];
            for (int i = 0; i < data.Length; i++)
            {
                int factor = data[i] ^ rem[0];
                Array.Copy(rem, 1, rem, 0, ecLen - 1);
                rem[ecLen - 1] = 0;
                for (int j = 0; j < ecLen; j++) rem[j] ^= GfMul(gen[j], factor);
            }
            return rem;
        }

        private static byte GfMul(int x, int y)
        {
            int z = 0;
            for (int i = 7; i >= 0; i--)
            {
                z = (z << 1) ^ ((z >> 7) * 0x11D);
                z ^= ((y >> i) & 1) * x;
            }
            return (byte)z;
        }

        private static void SetFunc(bool[,] m, bool[,] isFunc, int r, int c, bool dark)
        {
            if (r < 0 || c < 0 || r >= m.GetLength(0) || c >= m.GetLength(1)) return;
            m[r, c] = dark;
            isFunc[r, c] = true;
        }

        private static void DrawFinder(bool[,] m, bool[,] isFunc, int topR, int leftC)
        {
            for (int dr = -1; dr <= 7; dr++)
            {
                for (int dc = -1; dc <= 7; dc++)
                {
                    bool inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
                    bool dark = inside && (dr == 0 || dr == 6 || dc == 0 || dc == 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
                    SetFunc(m, isFunc, topR + dr, leftC + dc, dark);
                }
            }
        }

        private static void DrawFunctionPatterns(bool[,] m, bool[,] isFunc, int version, int size)
        {
            DrawFinder(m, isFunc, 0, 0);
            DrawFinder(m, isFunc, 0, size - 7);
            DrawFinder(m, isFunc, size - 7, 0);

            for (int i = 8; i < size - 8; i++)
            {
                SetFunc(m, isFunc, 6, i, i % 2 == 0);
                SetFunc(m, isFunc, i, 6, i % 2 == 0);
            }

            int ap = AlignPos[version];
            if (ap > 0)
            {
                for (int dr = -2; dr <= 2; dr++)
                {
                    for (int dc = -2; dc <= 2; dc++)
                    {
                        bool dark = Math.Max(Math.Abs(dr), Math.Abs(dc)) != 1;
                        SetFunc(m, isFunc, ap + dr, ap + dc, dark);
                    }
                }
            }

            // Reserve format info strips + mandatory dark module
            for (int i = 0; i <= 8; i++)
            {
                if (!isFunc[8, i]) SetFunc(m, isFunc, 8, i, false);
                if (!isFunc[i, 8]) SetFunc(m, isFunc, i, 8, false);
            }
            for (int i = 0; i < 8; i++)
            {
                SetFunc(m, isFunc, 8, size - 1 - i, false);
            }
            for (int i = 0; i < 7; i++)
            {
                SetFunc(m, isFunc, size - 1 - i, 8, false);
            }
            SetFunc(m, isFunc, size - 8, 8, true);
        }

        private static void PlaceDataBits(bool[,] m, bool[,] isFunc, byte[] cw, int size)
        {
            int bitIdx = 0;
            int totalBits = cw.Length * 8;
            bool upward = true;
            for (int right = size - 1; right >= 1; right -= 2)
            {
                if (right == 6) right = 5;
                for (int step = 0; step < size; step++)
                {
                    int r = upward ? (size - 1 - step) : step;
                    for (int j = 0; j < 2; j++)
                    {
                        int c = right - j;
                        if (!isFunc[r, c] && bitIdx < totalBits)
                        {
                            m[r, c] = ((cw[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) == 1;
                            bitIdx++;
                        }
                    }
                }
                upward = !upward;
            }
        }

        private static void ApplyMask(bool[,] m, bool[,] isFunc, int mask, int size)
        {
            for (int r = 0; r < size; r++)
            {
                for (int c = 0; c < size; c++)
                {
                    if (isFunc[r, c]) continue;
                    bool inv;
                    switch (mask)
                    {
                        case 0: inv = (r + c) % 2 == 0; break;
                        case 1: inv = r % 2 == 0; break;
                        case 2: inv = c % 3 == 0; break;
                        case 3: inv = (r + c) % 3 == 0; break;
                        case 4: inv = (r / 2 + c / 3) % 2 == 0; break;
                        case 5: inv = ((r * c) % 2) + ((r * c) % 3) == 0; break;
                        case 6: inv = (((r * c) % 2) + ((r * c) % 3)) % 2 == 0; break;
                        default: inv = (((r + c) % 2) + ((r * c) % 3)) % 2 == 0; break;
                    }
                    if (inv) m[r, c] = !m[r, c];
                }
            }
        }

        private static void DrawFormatInfo(bool[,] m, int bits, int size)
        {
            // ISO/IEC 18004 Fig 25: MSB (bit 14) starts at (8,0) & (size-1,8), LSB (bit 0) ends at (0,8) & (8,size-1)
            for (int i = 0; i <= 5; i++) m[8, i] = ((bits >> (14 - i)) & 1) == 1;
            m[8, 7] = ((bits >> 8) & 1) == 1;
            m[8, 8] = ((bits >> 7) & 1) == 1;
            m[7, 8] = ((bits >> 6) & 1) == 1;
            for (int i = 9; i < 15; i++) m[14 - i, 8] = ((bits >> (14 - i)) & 1) == 1;

            for (int i = 0; i < 7; i++) m[size - 1 - i, 8] = ((bits >> (14 - i)) & 1) == 1;
            for (int i = 7; i < 15; i++) m[8, size - 15 + i] = ((bits >> (14 - i)) & 1) == 1;
        }

        private static int ComputePenalty(bool[,] m, int size)
        {
            int pen = 0;
            for (int r = 0; r < size; r++)
            {
                int run = 1;
                for (int c = 1; c < size; c++)
                {
                    if (m[r, c] == m[r, c - 1]) run++;
                    else { if (run >= 5) pen += run - 2; run = 1; }
                }
                if (run >= 5) pen += run - 2;
            }
            for (int c = 0; c < size; c++)
            {
                int run = 1;
                for (int r = 1; r < size; r++)
                {
                    if (m[r, c] == m[r - 1, c]) run++;
                    else { if (run >= 5) pen += run - 2; run = 1; }
                }
                if (run >= 5) pen += run - 2;
            }
            for (int r = 0; r < size - 1; r++)
            {
                for (int c = 0; c < size - 1; c++)
                {
                    bool v = m[r, c];
                    if (m[r, c + 1] == v && m[r + 1, c] == v && m[r + 1, c + 1] == v) pen += 3;
                }
            }
            return pen;
        }
    }
}
